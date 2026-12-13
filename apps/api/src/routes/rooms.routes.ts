import {
  AssignRoleBodySchema,
  BlockUserBodySchema,
  ClosePublishedTracksBodySchema,
  CreateRoomBodySchema,
  InviteGuestBodySchema,
  MuteGuestBodySchema,
  PublishTracksBodySchema,
  RemoveGuestBodySchema,
  RenegotiateBodySchema,
  RespondInvitationBodySchema,
  ReviewJoinRequestBodySchema,
  SendChatBodySchema,
  SubscribeTracksBodySchema,
  UpdateTracksBodySchema,
  type RoomStateSnapshot,
  type SubscribeSyncResponse,
} from "@tiktok-live/shared-types";
import { signRoomAccessToken } from "../auth/tokens.js";
import {
  countActiveRooms,
  createNotification,
  insertLiveRoomRecord,
  listLiveRoomsFromD1,
  recordModerationAction,
  recordRoomEvent,
  recordRoomParticipantJoin,
  recordUserBlock,
  syncLiveRoomMetrics,
} from "../db/repository.js";
import type { AppEnv } from "../env.js";
import {
  createSfuProvider,
  errorJson,
  getOperationalGuardrails,
  getRoomStub,
  jsonResponse,
  parseBody,
  requireRoomAuth,
  requireUserAuth,
  unwrapRoomResult,
} from "../http/utils.js";
import { SfuProviderError } from "../media/cloudflare-sfu.provider.js";

const DISCOVERY_CACHE_KEY = "discovery:live:v1";

function safeSyncRoomD1(
  ctx: ExecutionContext,
  env: AppEnv,
  snapshot: RoomStateSnapshot,
): void {
  ctx.waitUntil(
    Promise.allSettled([
      syncLiveRoomMetrics(env.DB, {
        roomId: snapshot.room_id,
        roomStatus: snapshot.room_status,
        stageCount: snapshot.stage_members.length,
        viewerCount: snapshot.viewer_count,
        endedAt: snapshot.ended_at,
      }),
      env.CONFIG_KV.delete(DISCOVERY_CACHE_KEY),
    ]),
  );
}

export async function handleRoomRoutes(
  request: Request,
  env: AppEnv,
  ctx: ExecutionContext,
  method: string,
  path: string,
  requestId: string,
): Promise<Response | null> {
  const url = new URL(request.url);

  if (method === "GET" && path === "/api/v1/rooms") {
    const q = (url.searchParams.get("q") ?? "").trim();
    const category = (url.searchParams.get("category") ?? "all").trim();
    const limit = Math.max(1, Math.min(50, Number.parseInt(url.searchParams.get("limit") ?? "20", 10) || 20));
    const offset = Math.max(0, Number.parseInt(url.searchParams.get("offset") ?? "0", 10) || 0);

    const canUseCache = !q && (category === "all" || !category) && limit === 20 && offset === 0;
    if (canUseCache) {
      const cached = await env.CONFIG_KV.get(DISCOVERY_CACHE_KEY).catch(() => null);
      if (cached) {
        return jsonResponse(request, env, 200, JSON.parse(cached), requestId);
      }
    }

    const rooms = await listLiveRoomsFromD1(env.DB, { q, category, limit, offset }).catch(() => []);
    const payload = { rooms, limit, offset };
    if (canUseCache) {
      ctx.waitUntil(
        env.CONFIG_KV.put(DISCOVERY_CACHE_KEY, JSON.stringify(payload), { expirationTtl: 60 }).catch(() => undefined),
      );
    }
    return jsonResponse(request, env, 200, payload, requestId);
  }

  if (method === "POST" && path === "/api/v1/rooms") {
    const auth = await requireUserAuth(request, env);
    if (!auth.ok) return errorJson(request, env, auth.status, auth.code, auth.message, requestId);

    const guardrails = await getOperationalGuardrails(env);
    if (guardrails.admissionDisabled) {
      return errorJson(
        request,
        env,
        503,
        "ADMISSION_DISABLED",
        "New livestreams are temporarily paused by operations",
        requestId,
      );
    }

    const activeCount = await countActiveRooms(env.DB).catch(() => 0);
    if (activeCount >= guardrails.maxActiveRooms) {
      return errorJson(
        request,
        env,
        503,
        "MAX_ROOMS_REACHED",
        "Active livestream capacity limit reached",
        requestId,
      );
    }

    const body = await parseBody(request, CreateRoomBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }

    const effectiveCapacity = Math.min(body.data.stageCapacity, guardrails.maxStageCapacity);
    const roomId = crypto.randomUUID();
    const stub = getRoomStub(env, roomId);
    const initRes = await stub.initializeRoom({
      roomId,
      hostUserId: auth.claims.sub,
      hostDisplayName: auth.claims.displayName,
      title: body.data.title,
      stageCapacity: effectiveCapacity,
      audienceSubscriptionPolicy: body.data.audienceSubscriptionPolicy,
    });
    const unwrapped = unwrapRoomResult(request, env, initRes, requestId);
    if (!unwrapped.ok) return unwrapped.response;

    ctx.waitUntil(
      Promise.allSettled([
        insertLiveRoomRecord(env.DB, {
          roomId,
          hostUserId: auth.claims.sub,
          title: body.data.title,
          category: body.data.category,
          coverUrl: body.data.coverUrl ?? null,
          roomStatus: unwrapped.data.room_status,
          stageCapacity: effectiveCapacity,
          audienceSubscriptionPolicy: body.data.audienceSubscriptionPolicy,
          createdAt: unwrapped.data.created_at,
        }),
        env.CONFIG_KV.delete(DISCOVERY_CACHE_KEY),
      ]),
    );

    const roomToken = await signRoomAccessToken(
      {
        userId: auth.claims.sub,
        displayName: auth.claims.displayName,
        roomId,
        role: "HOST",
        roomRevision: unwrapped.data.room_revision,
      },
      env.ROOM_TOKEN_SECRET,
    );
    return jsonResponse(request, env, 201, { room: unwrapped.data, roomToken }, requestId);
  }

  const roomMatch = path.match(/^\/api\/v1\/rooms\/([^/]+)(\/.*)?$/);
  if (!roomMatch) {
    return null;
  }

  const roomId = decodeURIComponent(roomMatch[1]!);
  const subPath = roomMatch[2] ?? "";
  const stub = getRoomStub(env, roomId);

  if (method === "GET" && subPath === "") {
    const auth = await requireUserAuth(request, env);
    if (!auth.ok) return errorJson(request, env, auth.status, auth.code, auth.message, requestId);
    const snap = unwrapRoomResult(request, env, await stub.getSnapshot(), requestId);
    return snap.ok ? jsonResponse(request, env, 200, { room: snap.data }, requestId) : snap.response;
  }

  if (method === "POST" && subPath === "/join") {
    const auth = await requireUserAuth(request, env);
    if (!auth.ok) return errorJson(request, env, auth.status, auth.code, auth.message, requestId);

    const guardrails = await getOperationalGuardrails(env);
    const snapPre = await stub.getSnapshot();
    if (snapPre.ok && snapPre.data.viewer_count >= guardrails.maxViewersPerRoom) {
      const existingRole = snapPre.data.participants.find((p) => p.user_id === auth.claims.sub)?.role;
      if (!existingRole || existingRole === "VIEWER") {
        return errorJson(request, env, 503, "ROOM_VIEWER_LIMIT", "Room viewer threshold reached", requestId);
      }
    }

    const joinRes = unwrapRoomResult(
      request,
      env,
      await stub.joinParticipant({ userId: auth.claims.sub, displayName: auth.claims.displayName }),
      requestId,
    );
    if (!joinRes.ok) return joinRes.response;

    ctx.waitUntil(
      recordRoomParticipantJoin(env.DB, {
        roomId,
        userId: auth.claims.sub,
        role: joinRes.data.role,
      }).catch(() => undefined),
    );
    safeSyncRoomD1(ctx, env, joinRes.data.snapshot);

    const roomToken = await signRoomAccessToken(
      {
        userId: auth.claims.sub,
        displayName: auth.claims.displayName,
        roomId,
        role: joinRes.data.role,
        roomRevision: joinRes.data.snapshot.room_revision,
      },
      env.ROOM_TOKEN_SECRET,
    );
    return jsonResponse(
      request,
      env,
      200,
      { room: joinRes.data.snapshot, role: joinRes.data.role, roomToken },
      requestId,
    );
  }

  if (method === "GET" && subPath === "/ws") {
    const roomUser = await requireRoomAuth(request, env, roomId, true);
    if (!roomUser) {
      return errorJson(request, env, 401, "UNAUTHORIZED", "Valid room token required", requestId);
    }
    const wsUrl = new URL(request.url);
    wsUrl.searchParams.set("userId", roomUser.sub);
    wsUrl.searchParams.set("displayName", roomUser.displayName);
    return stub.fetch(new Request(wsUrl.toString(), request));
  }

  // All remaining routes require room-scoped token matching :roomId
  const roomUser = await requireRoomAuth(request, env, roomId);
  if (!roomUser) {
    return errorJson(request, env, 401, "UNAUTHORIZED", "Valid room token required for this room", requestId);
  }

  if (method === "POST" && subPath === "/end") {
    const endRes = unwrapRoomResult(
      request,
      env,
      await stub.endRoom({ actorUserId: roomUser.sub }),
      requestId,
    );
    if (!endRes.ok) return endRes.response;

    const sfu = createSfuProvider(env);
    ctx.waitUntil(
      Promise.allSettled([
        ...endRes.data.cleanupSessions.map((s) =>
          sfu.closeTracks({ sessionId: s.sessionId, mids: s.mids, force: true }),
        ),
        recordRoomEvent(env.DB, { roomId, actorUserId: roomUser.sub, eventType: "ROOM_ENDED" }),
      ]),
    );
    safeSyncRoomD1(ctx, env, endRes.data.snapshot);
    return jsonResponse(request, env, 200, { room: endRes.data.snapshot }, requestId);
  }

  if (method === "POST" && subPath === "/requests") {
    const reqRes = unwrapRoomResult(
      request,
      env,
      await stub.requestJoinStage({ userId: roomUser.sub, displayName: roomUser.displayName }),
      requestId,
    );
    return reqRes.ok ? jsonResponse(request, env, 201, { request: reqRes.data }, requestId) : reqRes.response;
  }

  if (method === "POST" && /^\/requests\/[^/]+\/review$/.test(subPath)) {
    const requestIdParam = decodeURIComponent(subPath.split("/")[2]!);
    const body = await parseBody(request, ReviewJoinRequestBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const revRes = unwrapRoomResult(
      request,
      env,
      await stub.reviewJoinRequest({
        actorUserId: roomUser.sub,
        requestId: requestIdParam,
        approve: body.data.approve,
      }),
      requestId,
    );
    if (!revRes.ok) return revRes.response;

    if (revRes.data.approved) {
      const approvedMember = revRes.data.snapshot.stage_members.find(
        (m) => m.state === "PROMOTING" && m.user_id !== revRes.data.snapshot.host_user_id,
      );
      if (approvedMember) {
        ctx.waitUntil(
          createNotification(env.DB, {
            userId: approvedMember.user_id,
            roomId,
            kind: "STAGE_APPROVED",
            title: "Stage request approved",
            body: `Host approved your request to join "${revRes.data.snapshot.title}" stage.`,
          }).catch(() => undefined),
        );
      }
    }
    safeSyncRoomD1(ctx, env, revRes.data.snapshot);
    return jsonResponse(request, env, 200, revRes.data, requestId);
  }

  if (method === "POST" && subPath === "/invitations") {
    const body = await parseBody(request, InviteGuestBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const invRes = unwrapRoomResult(
      request,
      env,
      await stub.inviteGuest({
        actorUserId: roomUser.sub,
        inviteeUserId: body.data.inviteeUserId,
        ttlSeconds: body.data.ttlSeconds,
      }),
      requestId,
    );
    if (!invRes.ok) return invRes.response;

    ctx.waitUntil(
      createNotification(env.DB, {
        userId: body.data.inviteeUserId,
        roomId,
        kind: "STAGE_INVITATION",
        title: "Invited to Live Stage",
        body: `${roomUser.displayName} invited you to join the live stage.`,
        payload: { invitationId: invRes.data.invitation.id, expiresAt: invRes.data.invitation.expires_at },
      }).catch(() => undefined),
    );
    return jsonResponse(request, env, 201, invRes.data, requestId);
  }

  if (method === "POST" && /^\/invitations\/[^/]+\/respond$/.test(subPath)) {
    const invitationId = decodeURIComponent(subPath.split("/")[2]!);
    const body = await parseBody(request, RespondInvitationBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const respRes = unwrapRoomResult(
      request,
      env,
      await stub.respondInvitation({
        userId: roomUser.sub,
        displayName: roomUser.displayName,
        invitationId,
        nonce: body.data.nonce,
        accept: body.data.accept,
      }),
      requestId,
    );
    if (respRes.ok) safeSyncRoomD1(ctx, env, respRes.data.snapshot);
    return respRes.ok ? jsonResponse(request, env, 200, respRes.data, requestId) : respRes.response;
  }

  if (method === "POST" && subPath === "/stage/leave") {
    const leaveRes = unwrapRoomResult(
      request,
      env,
      await stub.leaveStage({ userId: roomUser.sub }),
      requestId,
    );
    if (!leaveRes.ok) return leaveRes.response;

    if (leaveRes.data.cleanup.pubSessionId && leaveRes.data.cleanup.mids.length > 0) {
      const sfu = createSfuProvider(env);
      await sfu
        .closeTracks({
          sessionId: leaveRes.data.cleanup.pubSessionId,
          mids: leaveRes.data.cleanup.mids,
          force: true,
        })
        .catch(() => undefined);
    }
    safeSyncRoomD1(ctx, env, leaveRes.data.snapshot);
    return jsonResponse(request, env, 200, { room: leaveRes.data.snapshot }, requestId);
  }

  if (method === "POST" && subPath === "/stage/remove") {
    const body = await parseBody(request, RemoveGuestBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const remRes = unwrapRoomResult(
      request,
      env,
      await stub.removeGuest({
        actorUserId: roomUser.sub,
        targetUserId: body.data.targetUserId,
        ...(body.data.reason ? { reason: body.data.reason } : {}),
      }),
      requestId,
    );
    if (!remRes.ok) return remRes.response;

    if (remRes.data.cleanup.pubSessionId && remRes.data.cleanup.mids.length > 0) {
      const sfu = createSfuProvider(env);
      await sfu
        .closeTracks({
          sessionId: remRes.data.cleanup.pubSessionId,
          mids: remRes.data.cleanup.mids,
          force: true,
        })
        .catch(() => undefined);
    }
    ctx.waitUntil(
      recordModerationAction(env.DB, {
        roomId,
        actorUserId: roomUser.sub,
        targetUserId: body.data.targetUserId,
        actionType: "REMOVE_GUEST",
        ...(body.data.reason ? { reason: body.data.reason } : {}),
      }).catch(() => undefined),
    );
    safeSyncRoomD1(ctx, env, remRes.data.snapshot);
    return jsonResponse(request, env, 200, { room: remRes.data.snapshot }, requestId);
  }

  if (method === "POST" && subPath === "/stage/mute") {
    const body = await parseBody(request, MuteGuestBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const muteRes = unwrapRoomResult(
      request,
      env,
      await stub.setGuestMediaMuted({
        actorUserId: roomUser.sub,
        targetUserId: body.data.targetUserId,
        ...(body.data.audioMuted !== undefined ? { audioMuted: body.data.audioMuted } : {}),
        ...(body.data.videoMuted !== undefined ? { videoMuted: body.data.videoMuted } : {}),
      }),
      requestId,
    );
    if (!muteRes.ok) return muteRes.response;
    ctx.waitUntil(
      recordModerationAction(env.DB, {
        roomId,
        actorUserId: roomUser.sub,
        targetUserId: body.data.targetUserId,
        actionType: "MUTE_GUEST",
      }).catch(() => undefined),
    );
    return jsonResponse(request, env, 200, { room: muteRes.data }, requestId);
  }

  if (method === "POST" && subPath === "/roles") {
    const body = await parseBody(request, AssignRoleBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const roleRes = unwrapRoomResult(
      request,
      env,
      await stub.assignRole({
        actorUserId: roomUser.sub,
        targetUserId: body.data.targetUserId,
        role: body.data.role,
      }),
      requestId,
    );
    if (!roleRes.ok) return roleRes.response;
    ctx.waitUntil(
      recordRoomEvent(env.DB, {
        roomId,
        actorUserId: roomUser.sub,
        eventType: "ROLE_ASSIGNED",
        payload: body.data,
      }).catch(() => undefined),
    );
    return jsonResponse(request, env, 200, { room: roleRes.data }, requestId);
  }

  if (method === "POST" && subPath === "/blocks") {
    const body = await parseBody(request, BlockUserBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const blkRes = unwrapRoomResult(
      request,
      env,
      await stub.blockUser({
        actorUserId: roomUser.sub,
        targetUserId: body.data.targetUserId,
        ...(body.data.reason ? { reason: body.data.reason } : {}),
      }),
      requestId,
    );
    if (!blkRes.ok) return blkRes.response;

    if (blkRes.data.cleanup.pubSessionId && blkRes.data.cleanup.mids.length > 0) {
      const sfu = createSfuProvider(env);
      await sfu
        .closeTracks({
          sessionId: blkRes.data.cleanup.pubSessionId,
          mids: blkRes.data.cleanup.mids,
          force: true,
        })
        .catch(() => undefined);
    }
    ctx.waitUntil(
      recordUserBlock(env.DB, {
        roomId,
        blockedUserId: body.data.targetUserId,
        blockedBy: roomUser.sub,
        ...(body.data.reason ? { reason: body.data.reason } : {}),
      }).catch(() => undefined),
    );
    safeSyncRoomD1(ctx, env, blkRes.data.snapshot);
    return jsonResponse(request, env, 200, { room: blkRes.data.snapshot }, requestId);
  }

  if (method === "POST" && subPath === "/media/ice-servers") {
    const sfu = createSfuProvider(env);
    const iceServers = await sfu.generateIceServers(3600);
    return jsonResponse(request, env, 200, { iceServers }, requestId);
  }

  if (method === "POST" && subPath === "/media/publish/session") {
    const guardrails = await getOperationalGuardrails(env);
    if (guardrails.admissionDisabled) {
      return errorJson(request, env, 503, "ADMISSION_DISABLED", "Media admission temporarily disabled", requestId);
    }
    const authRes = unwrapRoomResult(
      request,
      env,
      await stub.authorizePublishSession({ userId: roomUser.sub }),
      requestId,
    );
    if (!authRes.ok) return authRes.response;

    const sfu = createSfuProvider(env);
    const session = await sfu.createSession(`${roomId}:${roomUser.sub}:pub`);
    await stub.registerSessionOwnership({
      sessionId: session.sessionId,
      userId: roomUser.sub,
      sessionKind: "pub",
    });
    return jsonResponse(request, env, 201, { sessionId: session.sessionId }, requestId);
  }

  if (method === "POST" && subPath === "/media/publish/tracks") {
    const authRes = unwrapRoomResult(
      request,
      env,
      await stub.authorizePublishSession({ userId: roomUser.sub }),
      requestId,
    );
    if (!authRes.ok) return authRes.response;

    const body = await parseBody(request, PublishTracksBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }

    const lockRes = unwrapRoomResult(
      request,
      env,
      await stub.beginSessionMutation({
        sessionId: body.data.sessionId,
        userId: roomUser.sub,
        requiredKind: "pub",
      }),
      requestId,
    );
    if (!lockRes.ok) return lockRes.response;

    const { lockEpoch } = lockRes.data;
    let pendingRenegotiation = false;
    try {
      const sfu = createSfuProvider(env);
      const sfuRes = await sfu.publishTracks({
        sessionId: body.data.sessionId,
        offerSdp: body.data.offerSdp,
        tracks: body.data.tracks.map((t) => ({ trackName: t.trackName, mid: t.mid })),
      });
      pendingRenegotiation = Boolean(sfuRes.requiresImmediateRenegotiation);

      const succeededTracks = body.data.tracks.filter((_, idx) => {
        const item = sfuRes.tracks[idx];
        return item && !item.errorCode;
      });
      const failedTracks = sfuRes.tracks.filter((item) => Boolean(item.errorCode));

      let roomSnapshot: RoomStateSnapshot | null = null;
      if (succeededTracks.length > 0) {
        const commitRes = unwrapRoomResult(
          request,
          env,
          await stub.commitPublications({
            userId: roomUser.sub,
            pubSessionId: body.data.sessionId,
            tracks: succeededTracks,
          }),
          requestId,
        );
        if (!commitRes.ok) return commitRes.response;
        roomSnapshot = commitRes.data;
        safeSyncRoomD1(ctx, env, roomSnapshot);
      }

      return jsonResponse(
        request,
        env,
        200,
        { sfu: sfuRes, committedCount: succeededTracks.length, failedTracks, room: roomSnapshot },
        requestId,
      );
    } catch (err) {
      if (err instanceof SfuProviderError && (err.status === 410 || err.status === 406 || err.status === 425)) {
        await stub.invalidateMediaSession({ sessionId: body.data.sessionId, userId: roomUser.sub });
        return errorJson(
          request,
          env,
          err.status === 410 ? 410 : 409,
          err.status === 410 ? "SFU_SESSION_EXPIRED" : "SFU_NEGOTIATION_DESYNC",
          err.message,
          requestId,
        );
      }
      throw err;
    } finally {
      await stub
        .releaseSessionMutation({ sessionId: body.data.sessionId, lockEpoch, pendingRenegotiation })
        .catch(() => undefined);
    }
  }

  if (method === "POST" && subPath === "/media/publish/tracks/close") {
    const body = await parseBody(request, ClosePublishedTracksBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const lockRes = unwrapRoomResult(
      request,
      env,
      await stub.beginSessionMutation({
        sessionId: body.data.sessionId,
        userId: roomUser.sub,
        requiredKind: "pub",
      }),
      requestId,
    );
    if (!lockRes.ok) return lockRes.response;

    const { lockEpoch } = lockRes.data;
    let pendingRenegotiation = false;
    try {
      const sfu = createSfuProvider(env);
      const sfuRes = await sfu
        .closeTracks({ sessionId: body.data.sessionId, mids: body.data.mids, force: true })
        .catch((err) => {
          if (err instanceof SfuProviderError && err.status === 410) {
            return { requiresImmediateRenegotiation: false, tracks: [] };
          }
          throw err;
        });
      pendingRenegotiation = Boolean(sfuRes.requiresImmediateRenegotiation);
      const closeRes = unwrapRoomResult(
        request,
        env,
        await stub.closePublishedTracks({
          userId: roomUser.sub,
          sessionId: body.data.sessionId,
          mids: body.data.mids,
        }),
        requestId,
      );
      if (closeRes.ok) safeSyncRoomD1(ctx, env, closeRes.data);
      return closeRes.ok
        ? jsonResponse(request, env, 200, { room: closeRes.data, sfu: sfuRes }, requestId)
        : closeRes.response;
    } finally {
      await stub
        .releaseSessionMutation({ sessionId: body.data.sessionId, lockEpoch, pendingRenegotiation })
        .catch(() => undefined);
    }
  }

  if (method === "POST" && subPath === "/media/subscribe/session") {
    const guardrails = await getOperationalGuardrails(env);
    if (guardrails.admissionDisabled) {
      return errorJson(request, env, 503, "ADMISSION_DISABLED", "Media admission temporarily disabled", requestId);
    }
    const sfu = createSfuProvider(env);
    const session = await sfu.createSession(`${roomId}:${roomUser.sub}:sub`);
    await stub.registerSessionOwnership({
      sessionId: session.sessionId,
      userId: roomUser.sub,
      sessionKind: "sub",
    });
    return jsonResponse(request, env, 201, { sessionId: session.sessionId }, requestId);
  }

  if (method === "POST" && subPath === "/media/subscribe/tracks") {
    const body = await parseBody(request, SubscribeTracksBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const planRes = unwrapRoomResult(
      request,
      env,
      await stub.planSubscriptionSync({
        sessionId: body.data.sessionId,
        userId: roomUser.sub,
        ...(body.data.preferredRid ? { preferredRid: body.data.preferredRid } : {}),
      }),
      requestId,
    );
    if (!planRes.ok) return planRes.response;
    if (!planRes.data.hasChanges) {
      const payload: SubscribeSyncResponse = {
        authorizedTracks: planRes.data.authorizedTracks,
        subscribedTracks: planRes.data.subscribedTracks,
        delta: { added: 0, removed: 0, updated: 0 },
        sfu: null,
      };
      return jsonResponse(request, env, 200, payload, requestId);
    }

    const plan = planRes.data;
    const sfu = createSfuProvider(env);
    let committed = false;
    try {
      let removedMids: string[] = [];
      if (plan.toRemove.length > 0) {
        const closeMids = plan.toRemove.map((r) => r.mid);
        const closeRes = await sfu.closeTracks({
          sessionId: body.data.sessionId,
          mids: closeMids,
          force: true,
        });
        removedMids = closeMids;
        if (closeRes.requiresImmediateRenegotiation && closeRes.sessionDescription) {
          const synced = unwrapRoomResult(
            request,
            env,
            await stub.commitSubscriptionSync({
              sessionId: body.data.sessionId,
              lockEpoch: plan.lockEpoch,
              removedMids,
              addedTracks: [],
              updatedTracks: [],
              pendingRenegotiation: true,
            }),
            requestId,
          );
          committed = true;
          if (!synced.ok) return synced.response;
          const payload: SubscribeSyncResponse = {
            authorizedTracks: plan.authorizedTracks,
            subscribedTracks: synced.data.subscribedTracks,
            delta: { added: 0, removed: removedMids.length, updated: 0 },
            sfu: {
              requiresImmediateRenegotiation: true,
              sessionDescription: closeRes.sessionDescription,
              tracks: [],
            },
          };
          return jsonResponse(request, env, 200, payload, requestId);
        }
      }

      let finalSfu = null;
      const addedTracks: Array<{
        publisherUserId: string;
        publisherSessionId: string;
        trackName: string;
        mid: string;
        kind: "audio" | "video";
        preferredRid?: string;
      }> = [];
      let updatedTracks: Array<{ mid: string; preferredRid: string }> = [];

      if (plan.toAdd.length > 0) {
        const addRes = await sfu.subscribeTracks({
          sessionId: body.data.sessionId,
          tracks: plan.toAdd.map((t) => ({
            sessionId: t.publisherSessionId,
            trackName: t.trackName,
            ...(t.simulcast ? { simulcast: t.simulcast } : {}),
          })),
        });
        finalSfu = addRes;
        plan.toAdd.forEach((wanted, idx) => {
          const result = addRes.tracks[idx];
          if (result && !result.errorCode && result.mid) {
            addedTracks.push({
              publisherUserId: wanted.publisherUserId,
              publisherSessionId: wanted.publisherSessionId,
              trackName: wanted.trackName,
              mid: result.mid,
              kind: wanted.kind,
              ...(wanted.simulcast?.preferredRid ? { preferredRid: wanted.simulcast.preferredRid } : {}),
            });
          }
        });
      } else if (plan.toUpdate.length > 0) {
        finalSfu = await sfu.updateTracks({ sessionId: body.data.sessionId, tracks: plan.toUpdate });
        updatedTracks = plan.toUpdate;
      }

      const pendingRenegotiation = Boolean(finalSfu?.requiresImmediateRenegotiation);
      const synced = unwrapRoomResult(
        request,
        env,
        await stub.commitSubscriptionSync({
          sessionId: body.data.sessionId,
          lockEpoch: plan.lockEpoch,
          removedMids,
          addedTracks,
          updatedTracks,
          pendingRenegotiation,
        }),
        requestId,
      );
      committed = true;
      if (!synced.ok) return synced.response;

      const payload: SubscribeSyncResponse = {
        authorizedTracks: plan.authorizedTracks,
        subscribedTracks: synced.data.subscribedTracks,
        delta: { added: addedTracks.length, removed: removedMids.length, updated: updatedTracks.length },
        sfu: finalSfu,
      };
      return jsonResponse(request, env, 200, payload, requestId);
    } catch (err) {
      if (err instanceof SfuProviderError && (err.status === 410 || err.status === 406 || err.status === 425)) {
        await stub.invalidateMediaSession({ sessionId: body.data.sessionId, userId: roomUser.sub });
        committed = true;
        return errorJson(
          request,
          env,
          err.status === 410 ? 410 : 409,
          err.status === 410 ? "SFU_SESSION_EXPIRED" : "SFU_NEGOTIATION_DESYNC",
          err.message,
          requestId,
        );
      }
      throw err;
    } finally {
      if (!committed) {
        await stub
          .releaseSessionMutation({ sessionId: body.data.sessionId, lockEpoch: plan.lockEpoch })
          .catch(() => undefined);
      }
    }
  }

  if (method === "PUT" && /^\/media\/sessions\/[^/]+\/renegotiate$/.test(subPath)) {
    const sessionId = decodeURIComponent(subPath.split("/")[3]!);
    const body = await parseBody(request, RenegotiateBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const lockRes = unwrapRoomResult(
      request,
      env,
      await stub.beginSessionMutation({
        sessionId,
        userId: roomUser.sub,
        allowDuringPendingRenegotiation: true,
      }),
      requestId,
    );
    if (!lockRes.ok) return lockRes.response;

    const { lockEpoch } = lockRes.data;
    try {
      const sfu = createSfuProvider(env);
      const sfuRes = await sfu.renegotiate({ sessionId, answerSdp: body.data.answerSdp });
      await stub.completeSessionRenegotiation({ sessionId, userId: roomUser.sub, lockEpoch, ok: sfuRes.ok });
      return jsonResponse(request, env, 200, sfuRes, requestId);
    } catch (err) {
      await stub.invalidateMediaSession({ sessionId, userId: roomUser.sub }).catch(() => undefined);
      if (err instanceof SfuProviderError && (err.status === 410 || err.status === 406 || err.status === 425)) {
        return errorJson(
          request,
          env,
          err.status === 410 ? 410 : 409,
          err.status === 410 ? "SFU_SESSION_EXPIRED" : "SFU_NEGOTIATION_DESYNC",
          err.message,
          requestId,
        );
      }
      throw err;
    }
  }

  if (method === "DELETE" && /^\/media\/sessions\/[^/]+$/.test(subPath)) {
    const sessionId = decodeURIComponent(subPath.split("/")[3]!);
    const ownRes = unwrapRoomResult(
      request,
      env,
      await stub.verifySessionOwner({ sessionId, userId: roomUser.sub }),
      requestId,
    );
    if (!ownRes.ok) return ownRes.response;
    await stub.invalidateMediaSession({ sessionId, userId: roomUser.sub });
    return jsonResponse(request, env, 200, { closed: true, sessionId }, requestId);
  }

  if (method === "PUT" && /^\/media\/sessions\/[^/]+\/tracks\/update$/.test(subPath)) {
    const sessionId = decodeURIComponent(subPath.split("/")[3]!);
    const body = await parseBody(request, UpdateTracksBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const lockRes = unwrapRoomResult(
      request,
      env,
      await stub.beginSessionMutation({ sessionId, userId: roomUser.sub }),
      requestId,
    );
    if (!lockRes.ok) return lockRes.response;

    const { lockEpoch } = lockRes.data;
    let pendingRenegotiation = false;
    try {
      const sfu = createSfuProvider(env);
      const sfuRes = await sfu.updateTracks({ sessionId, tracks: body.data.tracks });
      pendingRenegotiation = Boolean(sfuRes.requiresImmediateRenegotiation);
      return jsonResponse(request, env, 200, sfuRes, requestId);
    } finally {
      await stub
        .releaseSessionMutation({ sessionId, lockEpoch, pendingRenegotiation })
        .catch(() => undefined);
    }
  }

  if (method === "POST" && subPath === "/chat") {
    const body = await parseBody(request, SendChatBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const chatRes = unwrapRoomResult(
      request,
      env,
      await stub.sendChatMessage({
        userId: roomUser.sub,
        displayName: roomUser.displayName,
        body: body.data.body,
      }),
      requestId,
    );
    return chatRes.ok ? jsonResponse(request, env, 201, { message: chatRes.data }, requestId) : chatRes.response;
  }

  if (method === "DELETE" && /^\/chat\/[^/]+$/.test(subPath)) {
    const messageId = decodeURIComponent(subPath.split("/")[2]!);
    const delRes = unwrapRoomResult(
      request,
      env,
      await stub.deleteChatMessage({ actorUserId: roomUser.sub, messageId }),
      requestId,
    );
    if (delRes.ok) {
      ctx.waitUntil(
        recordModerationAction(env.DB, {
          roomId,
          actorUserId: roomUser.sub,
          targetUserId: messageId,
          actionType: "DELETE_CHAT",
        }).catch(() => undefined),
      );
    }
    return delRes.ok ? jsonResponse(request, env, 200, delRes.data, requestId) : delRes.response;
  }

  return null;
}
