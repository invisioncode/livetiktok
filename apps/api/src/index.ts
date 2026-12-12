import {
  CreateRoomBodySchema,
  DevTokenBodySchema,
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
  type RoomTokenClaims,
  type UserTokenClaims,
} from "@tiktok-live/shared-types";
import type { z } from "zod";
import { signRoomAccessToken, signUserAccessToken, verifyJwt } from "./auth/tokens.js";
import { RoomDO, type RoomResult } from "./do/room-do.js";
import type { AppEnv } from "./env.js";
import { CloudflareRealtimeSfuProvider, SfuProviderError } from "./media/cloudflare-sfu.provider.js";

export { RoomDO };

function getCorsHeaders(request: Request, env: AppEnv): Record<string, string> {
  const origin = request.headers.get("Origin");
  const allowed = (env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (origin && (allowed.includes("*") || allowed.includes(origin))) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
  }
  return {};
}

function jsonResponse(
  request: Request,
  env: AppEnv,
  status: number,
  body: unknown,
  requestId: string,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Request-Id": requestId,
      ...getCorsHeaders(request, env),
    },
  });
}

function errorJson(
  request: Request,
  env: AppEnv,
  status: number,
  code: string,
  message: string,
  requestId: string,
): Response {
  return jsonResponse(request, env, status, { error: { code, message }, requestId }, requestId);
}

function unwrapRoomResult<T>(
  request: Request,
  env: AppEnv,
  res: RoomResult<T>,
  requestId: string,
): { ok: true; data: T } | { ok: false; response: Response } {
  if (res.ok) return { ok: true, data: res.data };
  return {
    ok: false,
    response: errorJson(request, env, res.status, res.code, res.message, requestId),
  };
}

async function parseBody<S extends z.ZodTypeAny>(
  request: Request,
  schema: S,
): Promise<{ ok: true; data: z.infer<S> } | { ok: false; message: string }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { ok: false, message: "Request body must be valid JSON" };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
    };
  }
  return { ok: true, data: parsed.data };
}

function extractBearer(request: Request): string | null {
  const auth = request.headers.get("Authorization");
  if (!auth) return null;
  const [scheme, token] = auth.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) return null;
  return token;
}

async function requireUserAuth(
  request: Request,
  env: AppEnv,
): Promise<UserTokenClaims | null> {
  const token = extractBearer(request);
  if (!token) return null;
  const claims = await verifyJwt<UserTokenClaims>(token, env.JWT_SECRET);
  if (!claims || claims.typ !== "access" || !claims.sub) return null;
  return claims;
}

async function requireRoomAuth(
  request: Request,
  env: AppEnv,
  roomId: string,
  allowQueryToken = false,
): Promise<RoomTokenClaims | null> {
  const url = new URL(request.url);
  const token = extractBearer(request) ?? (allowQueryToken ? url.searchParams.get("token") : null);
  if (!token) return null;
  const claims = await verifyJwt<RoomTokenClaims>(token, env.ROOM_TOKEN_SECRET);
  if (!claims || claims.typ !== "room" || claims.roomId !== roomId || !claims.sub) {
    return null;
  }
  return claims;
}

function getRoomStub(env: AppEnv, roomId: string): DurableObjectStub<RoomDO> {
  return env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId));
}

function createSfuProvider(env: AppEnv): CloudflareRealtimeSfuProvider {
  return new CloudflareRealtimeSfuProvider({
    appId: env.SFU_APP_ID,
    appSecret: env.SFU_APP_SECRET,
    ...(env.TURN_KEY_ID ? { turnKeyId: env.TURN_KEY_ID } : {}),
    ...(env.TURN_KEY_API_TOKEN ? { turnApiToken: env.TURN_KEY_API_TOKEN } : {}),
  });
}

async function isAdmissionDisabled(env: AppEnv): Promise<boolean> {
  try {
    const flag = await env.CONFIG_KV.get("emergency:admission_disabled");
    return flag === "true" || flag === "1";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: AppEnv, ctx: ExecutionContext): Promise<Response> {
    const started = Date.now();
    const requestId = crypto.randomUUID();
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: getCorsHeaders(request, env) });
    }

    let response: Response;
    try {
      if (method === "GET" && path === "/health") {
        response = jsonResponse(
          request,
          env,
          200,
          { ok: true, environment: env.ENVIRONMENT, service: "tiktok-live-api" },
          requestId,
        );
      } else if (method === "POST" && path === "/api/v1/dev/token") {
        if (env.ENVIRONMENT !== "development" && env.ENVIRONMENT !== "test") {
          response = errorJson(request, env, 404, "NOT_FOUND", "Route not found", requestId);
        } else {
          const body = await parseBody(request, DevTokenBodySchema);
          if (!body.ok) {
            response = errorJson(request, env, 400, "VALIDATION_ERROR", body.message, requestId);
          } else {
            const accessToken = await signUserAccessToken(
              {
                userId: body.data.userId,
                displayName: body.data.displayName,
                systemRole: body.data.systemRole,
              },
              env.JWT_SECRET,
            );
            response = jsonResponse(
              request,
              env,
              200,
              {
                accessToken,
                user: {
                  userId: body.data.userId,
                  displayName: body.data.displayName,
                  systemRole: body.data.systemRole,
                },
              },
              requestId,
            );
          }
        }
      } else if (method === "POST" && path === "/api/v1/rooms") {
        const user = await requireUserAuth(request, env);
        if (!user) {
          response = errorJson(request, env, 401, "UNAUTHORIZED", "Valid access token required", requestId);
        } else if (await isAdmissionDisabled(env)) {
          response = errorJson(
            request,
            env,
            503,
            "ADMISSION_DISABLED",
            "New livestreams are temporarily paused by operations",
            requestId,
          );
        } else {
          const body = await parseBody(request, CreateRoomBodySchema);
          if (!body.ok) {
            response = errorJson(request, env, 400, "VALIDATION_ERROR", body.message, requestId);
          } else {
            const roomId = crypto.randomUUID();
            const stub = getRoomStub(env, roomId);
            const initRes = await stub.initializeRoom({
              roomId,
              hostUserId: user.sub,
              hostDisplayName: user.displayName,
              title: body.data.title,
              stageCapacity: body.data.stageCapacity,
              audienceSubscriptionPolicy: body.data.audienceSubscriptionPolicy,
            });
            const unwrapped = unwrapRoomResult(request, env, initRes, requestId);
            if (!unwrapped.ok) {
              response = unwrapped.response;
            } else {
              const roomToken = await signRoomAccessToken(
                {
                  userId: user.sub,
                  displayName: user.displayName,
                  roomId,
                  role: "HOST",
                  roomRevision: unwrapped.data.room_revision,
                },
                env.ROOM_TOKEN_SECRET,
              );
              response = jsonResponse(
                request,
                env,
                201,
                { room: unwrapped.data, roomToken },
                requestId,
              );
            }
          }
        }
      } else {
        const roomMatch = path.match(/^\/api\/v1\/rooms\/([^/]+)(\/.*)?$/);
        if (!roomMatch) {
          response = errorJson(request, env, 404, "NOT_FOUND", "Route not found", requestId);
        } else {
          const roomId = decodeURIComponent(roomMatch[1]!);
          const subPath = roomMatch[2] ?? "";
          const stub = getRoomStub(env, roomId);

          if (method === "GET" && subPath === "") {
            const user = await requireUserAuth(request, env);
            if (!user) {
              response = errorJson(request, env, 401, "UNAUTHORIZED", "Valid access token required", requestId);
            } else {
              const snap = unwrapRoomResult(request, env, await stub.getSnapshot(), requestId);
              response = snap.ok
                ? jsonResponse(request, env, 200, { room: snap.data }, requestId)
                : snap.response;
            }
          } else if (method === "POST" && subPath === "/join") {
            const user = await requireUserAuth(request, env);
            if (!user) {
              response = errorJson(request, env, 401, "UNAUTHORIZED", "Valid access token required", requestId);
            } else {
              const joinRes = unwrapRoomResult(
                request,
                env,
                await stub.joinParticipant({ userId: user.sub, displayName: user.displayName }),
                requestId,
              );
              if (!joinRes.ok) {
                response = joinRes.response;
              } else {
                const roomToken = await signRoomAccessToken(
                  {
                    userId: user.sub,
                    displayName: user.displayName,
                    roomId,
                    role: joinRes.data.role,
                    roomRevision: joinRes.data.snapshot.room_revision,
                  },
                  env.ROOM_TOKEN_SECRET,
                );
                response = jsonResponse(
                  request,
                  env,
                  200,
                  { room: joinRes.data.snapshot, role: joinRes.data.role, roomToken },
                  requestId,
                );
              }
            }
          } else if (method === "GET" && subPath === "/ws") {
            const roomUser = await requireRoomAuth(request, env, roomId, true);
            if (!roomUser) {
              response = errorJson(request, env, 401, "UNAUTHORIZED", "Valid room token required", requestId);
            } else {
              const wsUrl = new URL(request.url);
              wsUrl.searchParams.set("userId", roomUser.sub);
              wsUrl.searchParams.set("displayName", roomUser.displayName);
              response = await stub.fetch(new Request(wsUrl.toString(), request));
            }
          } else {
            // All remaining room mutations require a valid room-scoped token matching :roomId
            const roomUser = await requireRoomAuth(request, env, roomId);
            if (!roomUser) {
              response = errorJson(request, env, 401, "UNAUTHORIZED", "Valid room token required for this room", requestId);
            } else if (method === "POST" && subPath === "/end") {
              const endRes = unwrapRoomResult(
                request,
                env,
                await stub.endRoom({ actorUserId: roomUser.sub }),
                requestId,
              );
              if (!endRes.ok) {
                response = endRes.response;
              } else {
                const sfu = createSfuProvider(env);
                const cleanupPromise = Promise.allSettled(
                  endRes.data.cleanupSessions.map((s) =>
                    sfu.closeTracks({ sessionId: s.sessionId, mids: s.mids, force: true }),
                  ),
                );
                ctx.waitUntil(cleanupPromise);
                response = jsonResponse(request, env, 200, { room: endRes.data.snapshot }, requestId);
              }
            } else if (method === "POST" && subPath === "/requests") {
              const reqRes = unwrapRoomResult(
                request,
                env,
                await stub.requestJoinStage({ userId: roomUser.sub, displayName: roomUser.displayName }),
                requestId,
              );
              response = reqRes.ok
                ? jsonResponse(request, env, 201, { request: reqRes.data }, requestId)
                : reqRes.response;
            } else if (method === "POST" && /^\/requests\/[^/]+\/review$/.test(subPath)) {
              const requestIdParam = decodeURIComponent(subPath.split("/")[2]!);
              const body = await parseBody(request, ReviewJoinRequestBodySchema);
              if (!body.ok) {
                response = errorJson(request, env, 400, "VALIDATION_ERROR", body.message, requestId);
              } else {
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
                response = revRes.ok
                  ? jsonResponse(request, env, 200, revRes.data, requestId)
                  : revRes.response;
              }
            } else if (method === "POST" && subPath === "/invitations") {
              const body = await parseBody(request, InviteGuestBodySchema);
              if (!body.ok) {
                response = errorJson(request, env, 400, "VALIDATION_ERROR", body.message, requestId);
              } else {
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
                response = invRes.ok
                  ? jsonResponse(request, env, 201, invRes.data, requestId)
                  : invRes.response;
              }
            } else if (method === "POST" && /^\/invitations\/[^/]+\/respond$/.test(subPath)) {
              const invitationId = decodeURIComponent(subPath.split("/")[2]!);
              const body = await parseBody(request, RespondInvitationBodySchema);
              if (!body.ok) {
                response = errorJson(request, env, 400, "VALIDATION_ERROR", body.message, requestId);
              } else {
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
                response = respRes.ok
                  ? jsonResponse(request, env, 200, respRes.data, requestId)
                  : respRes.response;
              }
            } else if (method === "POST" && subPath === "/stage/leave") {
              const leaveRes = unwrapRoomResult(
                request,
                env,
                await stub.leaveStage({ userId: roomUser.sub }),
                requestId,
              );
              if (!leaveRes.ok) {
                response = leaveRes.response;
              } else {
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
                response = jsonResponse(request, env, 200, { room: leaveRes.data.snapshot }, requestId);
              }
            } else if (method === "POST" && subPath === "/stage/remove") {
              const body = await parseBody(request, RemoveGuestBodySchema);
              if (!body.ok) {
                response = errorJson(request, env, 400, "VALIDATION_ERROR", body.message, requestId);
              } else {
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
                if (!remRes.ok) {
                  response = remRes.response;
                } else {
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
                  response = jsonResponse(request, env, 200, { room: remRes.data.snapshot }, requestId);
                }
              }
            } else if (method === "POST" && subPath === "/stage/mute") {
              const body = await parseBody(request, MuteGuestBodySchema);
              if (!body.ok) {
                response = errorJson(request, env, 400, "VALIDATION_ERROR", body.message, requestId);
              } else {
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
                response = muteRes.ok
                  ? jsonResponse(request, env, 200, { room: muteRes.data }, requestId)
                  : muteRes.response;
              }
            } else if (method === "POST" && subPath === "/media/ice-servers") {
              const sfu = createSfuProvider(env);
              const iceServers = await sfu.generateIceServers(3600);
              response = jsonResponse(request, env, 200, { iceServers }, requestId);
            } else if (method === "POST" && subPath === "/media/publish/session") {
              if (await isAdmissionDisabled(env)) {
                response = errorJson(
                  request,
                  env,
                  503,
                  "ADMISSION_DISABLED",
                  "Media session admission temporarily disabled",
                  requestId,
                );
              } else {
                // Strictly check stage publish authorization BEFORE calling Cloudflare SFU
                const authRes = unwrapRoomResult(
                  request,
                  env,
                  await stub.authorizePublishSession({ userId: roomUser.sub }),
                  requestId,
                );
                if (!authRes.ok) {
                  response = authRes.response;
                } else {
                  const sfu = createSfuProvider(env);
                  const session = await sfu.createSession(`${roomId}:${roomUser.sub}:pub`);
                  await stub.registerSessionOwnership({
                    sessionId: session.sessionId,
                    userId: roomUser.sub,
                    sessionKind: "pub",
                  });
                  response = jsonResponse(request, env, 201, { sessionId: session.sessionId }, requestId);
                }
              }
            } else if (method === "POST" && subPath === "/media/publish/tracks") {
              const authRes = unwrapRoomResult(
                request,
                env,
                await stub.authorizePublishSession({ userId: roomUser.sub }),
                requestId,
              );
              if (!authRes.ok) {
                response = authRes.response;
              } else {
                const body = await parseBody(request, PublishTracksBodySchema);
                if (!body.ok) {
                  response = errorJson(request, env, 400, "VALIDATION_ERROR", body.message, requestId);
                } else {
                  const ownRes = unwrapRoomResult(
                    request,
                    env,
                    await stub.verifySessionOwner({ sessionId: body.data.sessionId, userId: roomUser.sub }),
                    requestId,
                  );
                  if (!ownRes.ok) {
                    response = ownRes.response;
                  } else if (ownRes.data.sessionKind !== "pub") {
                    response = errorJson(request, env, 403, "FORBIDDEN", "Cannot publish tracks on a subscribe session", requestId);
                  } else {
                    const sfu = createSfuProvider(env);
                    const sfuRes = await sfu.publishTracks({
                      sessionId: body.data.sessionId,
                      offerSdp: body.data.offerSdp,
                      tracks: body.data.tracks.map((t) => ({ trackName: t.trackName, mid: t.mid })),
                    });

                    // Retain only tracks without per-item errorCode even on HTTP 200
                    const succeededTracks = body.data.tracks.filter((_, idx) => {
                      const item = sfuRes.tracks[idx];
                      return item && !item.errorCode;
                    });
                    const failedTracks = sfuRes.tracks.filter((item) => Boolean(item.errorCode));

                    let roomSnapshot = null;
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
                      if (!commitRes.ok) {
                        response = commitRes.response;
                        return response;
                      }
                      roomSnapshot = commitRes.data;
                    }

                    response = jsonResponse(
                      request,
                      env,
                      200,
                      {
                        sfu: sfuRes,
                        committedCount: succeededTracks.length,
                        failedTracks,
                        room: roomSnapshot,
                      },
                      requestId,
                    );
                  }
                }
              }
            } else if (method === "POST" && subPath === "/media/subscribe/session") {
              if (await isAdmissionDisabled(env)) {
                response = errorJson(
                  request,
                  env,
                  503,
                  "ADMISSION_DISABLED",
                  "Media session admission temporarily disabled",
                  requestId,
                );
              } else {
                const sfu = createSfuProvider(env);
                const session = await sfu.createSession(`${roomId}:${roomUser.sub}:sub`);
                await stub.registerSessionOwnership({
                  sessionId: session.sessionId,
                  userId: roomUser.sub,
                  sessionKind: "sub",
                });
                response = jsonResponse(request, env, 201, { sessionId: session.sessionId }, requestId);
              }
            } else if (method === "POST" && subPath === "/media/subscribe/tracks") {
              const body = await parseBody(request, SubscribeTracksBodySchema);
              if (!body.ok) {
                response = errorJson(request, env, 400, "VALIDATION_ERROR", body.message, requestId);
              } else {
                const ownRes = unwrapRoomResult(
                  request,
                  env,
                  await stub.verifySessionOwner({ sessionId: body.data.sessionId, userId: roomUser.sub }),
                  requestId,
                );
                if (!ownRes.ok) {
                  response = ownRes.response;
                } else if (ownRes.data.sessionKind !== "sub") {
                  response = errorJson(request, env, 403, "FORBIDDEN", "Cannot subscribe on a publish session", requestId);
                } else {
                  const subRes = unwrapRoomResult(
                    request,
                    env,
                    await stub.getAuthorizedSubscriptions({
                      userId: roomUser.sub,
                      ...(body.data.preferredRid ? { preferredRid: body.data.preferredRid } : {}),
                    }),
                    requestId,
                  );
                  if (!subRes.ok) {
                    response = subRes.response;
                  } else if (subRes.data.tracks.length === 0) {
                    response = jsonResponse(
                      request,
                      env,
                      200,
                      { authorizedTracks: [], sfu: null },
                      requestId,
                    );
                  } else {
                    const sfu = createSfuProvider(env);
                    const sfuRes = await sfu.subscribeTracks({
                      sessionId: body.data.sessionId,
                      tracks: subRes.data.tracks.map((t) => ({
                        sessionId: t.publisherSessionId,
                        trackName: t.trackName,
                        ...(t.simulcast ? { simulcast: t.simulcast } : {}),
                      })),
                    });
                    response = jsonResponse(
                      request,
                      env,
                      200,
                      { authorizedTracks: subRes.data.tracks, sfu: sfuRes },
                      requestId,
                    );
                  }
                }
              }
            } else if (method === "PUT" && /^\/media\/sessions\/[^/]+\/renegotiate$/.test(subPath)) {
              const sessionId = decodeURIComponent(subPath.split("/")[3]!);
              const body = await parseBody(request, RenegotiateBodySchema);
              if (!body.ok) {
                response = errorJson(request, env, 400, "VALIDATION_ERROR", body.message, requestId);
              } else {
                const ownRes = unwrapRoomResult(
                  request,
                  env,
                  await stub.verifySessionOwner({ sessionId, userId: roomUser.sub }),
                  requestId,
                );
                if (!ownRes.ok) {
                  response = ownRes.response;
                } else {
                  const sfu = createSfuProvider(env);
                  const sfuRes = await sfu.renegotiate({ sessionId, answerSdp: body.data.answerSdp });
                  response = jsonResponse(request, env, 200, sfuRes, requestId);
                }
              }
            } else if (method === "PUT" && /^\/media\/sessions\/[^/]+\/tracks\/update$/.test(subPath)) {
              const sessionId = decodeURIComponent(subPath.split("/")[3]!);
              const body = await parseBody(request, UpdateTracksBodySchema);
              if (!body.ok) {
                response = errorJson(request, env, 400, "VALIDATION_ERROR", body.message, requestId);
              } else {
                const ownRes = unwrapRoomResult(
                  request,
                  env,
                  await stub.verifySessionOwner({ sessionId, userId: roomUser.sub }),
                  requestId,
                );
                if (!ownRes.ok) {
                  response = ownRes.response;
                } else {
                  const sfu = createSfuProvider(env);
                  const sfuRes = await sfu.updateTracks({ sessionId, tracks: body.data.tracks });
                  response = jsonResponse(request, env, 200, sfuRes, requestId);
                }
              }
            } else if (method === "POST" && subPath === "/chat") {
              const body = await parseBody(request, SendChatBodySchema);
              if (!body.ok) {
                response = errorJson(request, env, 400, "VALIDATION_ERROR", body.message, requestId);
              } else {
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
                response = chatRes.ok
                  ? jsonResponse(request, env, 201, { message: chatRes.data }, requestId)
                  : chatRes.response;
              }
            } else if (method === "DELETE" && /^\/chat\/[^/]+$/.test(subPath)) {
              const messageId = decodeURIComponent(subPath.split("/")[2]!);
              const delRes = unwrapRoomResult(
                request,
                env,
                await stub.deleteChatMessage({ actorUserId: roomUser.sub, messageId }),
                requestId,
              );
              response = delRes.ok
                ? jsonResponse(request, env, 200, delRes.data, requestId)
                : delRes.response;
            } else {
              response = errorJson(request, env, 404, "NOT_FOUND", "Route not found", requestId);
            }
          }
        }
      }
    } catch (err) {
      if (err instanceof SfuProviderError) {
        response = errorJson(request, env, err.status, err.errorCode, err.message, requestId);
      } else {
        const msg = err instanceof Error ? err.message : "Internal server error";
        response = errorJson(request, env, 500, "INTERNAL_ERROR", msg, requestId);
      }
    }

    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        requestId,
        method,
        path,
        status: response.status,
        durationMs: Date.now() - started,
      }),
    );
    return response;
  },
};
