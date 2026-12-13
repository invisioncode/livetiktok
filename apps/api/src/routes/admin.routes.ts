import {
  AdminBootstrapBodySchema,
  ReviewReportBodySchema,
  UpdateGuardrailsBodySchema,
  UpdateUserStatusBodySchema,
} from "@tiktok-live/shared-types";
import { hashPassword } from "../auth/password.js";
import { sha256Hex } from "../auth/tokens.js";
import {
  createNotification,
  createRegisteredUser,
  getUserProfile,
  recordModerationAction,
  syncLiveRoomMetrics,
  writeAuditLog,
} from "../db/repository.js";
import type { AppEnv } from "../env.js";
import {
  createSfuProvider,
  errorJson,
  getOperationalGuardrails,
  getRoomStub,
  jsonResponse,
  parseBody,
  requireAdminAuth,
  unwrapRoomResult,
} from "../http/utils.js";

export async function handleAdminRoutes(
  request: Request,
  env: AppEnv,
  ctx: ExecutionContext,
  method: string,
  path: string,
  requestId: string,
): Promise<Response | null> {
  if (!path.startsWith("/api/v1/admin")) {
    return null;
  }

  // Optional Cloudflare Access enforcement for Zero Trust perimeter
  if (env.REQUIRE_CF_ACCESS === "true") {
    const cfEmail = request.headers.get("Cf-Access-Authenticated-User-Email");
    if (!cfEmail) {
      return errorJson(
        request,
        env,
        403,
        "CF_ACCESS_REQUIRED",
        "Cloudflare Access authenticated identity required",
        requestId,
      );
    }
  }

  // Safe one-time first-ADMIN bootstrap (only enabled when ADMIN_BOOTSTRAP_SECRET is set and 0 ADMINs exist)
  if (method === "POST" && path === "/api/v1/admin/bootstrap") {
    if (!env.ADMIN_BOOTSTRAP_SECRET) {
      return errorJson(request, env, 404, "NOT_FOUND", "Admin bootstrap is not enabled", requestId);
    }
    const provided = request.headers.get("X-Admin-Bootstrap-Secret") ?? "";
    const [expectedHash, providedHash] = await Promise.all([
      sha256Hex(env.ADMIN_BOOTSTRAP_SECRET),
      sha256Hex(provided),
    ]);
    if (expectedHash !== providedHash || !provided) {
      return errorJson(request, env, 403, "FORBIDDEN", "Invalid bootstrap secret", requestId);
    }

    const existingAdmin = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM users WHERE system_role = 'ADMIN' AND deleted_at IS NULL",
    ).first<{ cnt: number }>();
    if ((existingAdmin?.cnt ?? 0) > 0) {
      return errorJson(
        request,
        env,
        409,
        "ADMIN_ALREADY_EXISTS",
        "Initial ADMIN already exists; bootstrap is permanently locked",
        requestId,
      );
    }

    const body = await parseBody(request, AdminBootstrapBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }

    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(body.data.password);
    try {
      await createRegisteredUser(env.DB, {
        userId,
        username: body.data.username,
        email: body.data.email,
        passwordHash,
        displayName: body.data.displayName,
        systemRole: "ADMIN",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/unique/i.test(msg)) {
        return errorJson(request, env, 409, "USER_EXISTS", "Username or email already exists", requestId);
      }
      throw err;
    }

    await writeAuditLog(env.DB, {
      actorUserId: userId,
      action: "ADMIN_BOOTSTRAP",
      targetType: "user",
      targetId: userId,
      metadata: { username: body.data.username.toLowerCase() },
    });
    const user = await getUserProfile(env.DB, userId);
    return jsonResponse(request, env, 201, { user }, requestId);
  }

  const auth = await requireAdminAuth(request, env);
  if (!auth.ok) {
    return errorJson(request, env, auth.status, auth.code, auth.message, requestId);
  }
  const adminUserId = auth.claims.sub;
  const url = new URL(request.url);

  if (method === "GET" && path === "/api/v1/admin/overview") {
    const [liveStats, userStats, openReports, guardrails] = await Promise.all([
      env.DB.prepare(
        `SELECT
           COUNT(*) AS active_rooms,
           COALESCE(SUM(stage_count), 0) AS active_stage_publishers,
           COALESCE(SUM(viewer_count), 0) AS active_viewers
         FROM live_rooms
         WHERE room_status IN ('INITIALIZING', 'LIVE', 'HOST_RECONNECTING')`,
      ).first<{ active_rooms: number; active_stage_publishers: number; active_viewers: number }>(),
      env.DB.prepare(
        `SELECT COUNT(*) AS total_users,
                SUM(CASE WHEN account_status = 'ACTIVE' THEN 1 ELSE 0 END) AS active_users,
                SUM(CASE WHEN account_status != 'ACTIVE' THEN 1 ELSE 0 END) AS restricted_users
         FROM users WHERE deleted_at IS NULL`,
      ).first<{ total_users: number; active_users: number; restricted_users: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS open_reports FROM reports WHERE status = 'OPEN'").first<{
        open_reports: number;
      }>(),
      getOperationalGuardrails(env),
    ]);

    const viewers = liveStats?.active_viewers ?? 0;
    const publishers = liveStats?.active_stage_publishers ?? 0;
    // Honest analytical estimate using COST_MODEL baseline:
    // ~0.625 GB/viewer-hr under default HOST_PLUS_ACTIVE_SPEAKER policy; stage cross-sub ~0.27 GB/hr per track pair
    const estimatedHourlyEgressGb = Number((viewers * 0.625 + publishers * 0.35).toFixed(3));

    return jsonResponse(
      request,
      env,
      200,
      {
        health: { ok: true, environment: env.ENVIRONMENT, ts: Date.now() },
        metrics: {
          activeRooms: liveStats?.active_rooms ?? 0,
          activeStagePublishers: publishers,
          activeViewers: viewers,
          totalUsers: userStats?.total_users ?? 0,
          activeUsers: userStats?.active_users ?? 0,
          restrictedUsers: userStats?.restricted_users ?? 0,
          openReports: openReports?.open_reports ?? 0,
          estimatedHourlyEgressGb,
        },
        guardrails,
      },
      requestId,
    );
  }

  if (method === "GET" && path === "/api/v1/admin/users") {
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
    const status = (url.searchParams.get("status") ?? "").trim().toUpperCase();
    const conds = ["u.deleted_at IS NULL"];
    const params: unknown[] = [];
    if (status && ["ACTIVE", "SUSPENDED", "BANNED"].includes(status)) {
      conds.push("u.account_status = ?");
      params.push(status);
    }
    if (q) {
      conds.push("(LOWER(u.username) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(p.display_name) LIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    const rows = await env.DB.prepare(
      `SELECT u.id AS user_id, u.username, u.email, u.system_role, u.account_status, u.created_at,
              p.display_name, p.avatar_url
       FROM users u
       JOIN user_profiles p ON p.user_id = u.id
       WHERE ${conds.join(" AND ")}
       ORDER BY u.created_at DESC
       LIMIT 100`,
    )
      .bind(...params)
      .all();
    return jsonResponse(request, env, 200, { users: rows.results }, requestId);
  }

  if (method === "PATCH" && /^\/api\/v1\/admin\/users\/[^/]+\/status$/.test(path)) {
    const targetUserId = decodeURIComponent(path.split("/")[5]!);
    if (targetUserId === adminUserId) {
      return errorJson(request, env, 400, "VALIDATION_ERROR", "Cannot modify your own account status", requestId);
    }
    const body = await parseBody(request, UpdateUserStatusBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }

    const existing = await env.DB.prepare("SELECT id FROM users WHERE id = ?")
      .bind(targetUserId)
      .first<{ id: string }>();
    if (!existing) {
      return errorJson(request, env, 404, "USER_NOT_FOUND", "Target user not found", requestId);
    }

    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET account_status = ?, updated_at = ? WHERE id = ?").bind(
        body.data.accountStatus,
        now,
        targetUserId,
      ),
      env.DB.prepare("UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").bind(
        now,
        targetUserId,
      ),
    ]);
    await recordModerationAction(env.DB, {
      roomId: null,
      actorUserId: adminUserId,
      targetUserId,
      actionType: `ACCOUNT_${body.data.accountStatus}`,
      ...(body.data.reason ? { reason: body.data.reason } : {}),
    });
    await writeAuditLog(env.DB, {
      actorUserId: adminUserId,
      action: "ADMIN_UPDATE_USER_STATUS",
      targetType: "user",
      targetId: targetUserId,
      metadata: body.data,
    });
    return jsonResponse(request, env, 200, { userId: targetUserId, accountStatus: body.data.accountStatus }, requestId);
  }

  if (method === "GET" && path === "/api/v1/admin/rooms") {
    const status = (url.searchParams.get("status") ?? "").trim().toUpperCase();
    const conds: string[] = [];
    const params: unknown[] = [];
    if (status && ["INITIALIZING", "LIVE", "HOST_RECONNECTING", "ENDED"].includes(status)) {
      conds.push("r.room_status = ?");
      params.push(status);
    }
    const whereSql = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
    const rows = await env.DB.prepare(
      `SELECT r.*, p.display_name AS host_display_name, u.username AS host_username
       FROM live_rooms r
       JOIN users u ON u.id = r.host_user_id
       JOIN user_profiles p ON p.user_id = r.host_user_id
       ${whereSql}
       ORDER BY r.created_at DESC
       LIMIT 100`,
    )
      .bind(...params)
      .all();
    return jsonResponse(request, env, 200, { rooms: rows.results }, requestId);
  }

  if (method === "GET" && /^\/api\/v1\/admin\/rooms\/[^/]+$/.test(path)) {
    const roomId = decodeURIComponent(path.split("/")[5]!);
    const stub = getRoomStub(env, roomId);
    const snapRes = unwrapRoomResult(request, env, await stub.getSnapshot(), requestId);
    if (!snapRes.ok) return snapRes.response;
    return jsonResponse(request, env, 200, { room: snapRes.data }, requestId);
  }

  if (method === "POST" && /^\/api\/v1\/admin\/rooms\/[^/]+\/force-end$/.test(path)) {
    const roomId = decodeURIComponent(path.split("/")[5]!);
    const stub = getRoomStub(env, roomId);
    const endRes = unwrapRoomResult(
      request,
      env,
      await stub.forceEndByAdmin({ reason: "Terminated by platform moderator" }),
      requestId,
    );
    if (!endRes.ok) return endRes.response;

    const sfu = createSfuProvider(env);
    ctx.waitUntil(
      Promise.allSettled(
        endRes.data.cleanupSessions.map((s) =>
          sfu.closeTracks({ sessionId: s.sessionId, mids: s.mids, force: true }),
        ),
      ),
    );
    await syncLiveRoomMetrics(env.DB, {
      roomId,
      roomStatus: endRes.data.snapshot.room_status,
      stageCount: endRes.data.snapshot.stage_members.length,
      viewerCount: endRes.data.snapshot.viewer_count,
      endedAt: endRes.data.snapshot.ended_at ?? Date.now(),
    }).catch(() => undefined);
    await env.CONFIG_KV.delete("discovery:live:v1").catch(() => undefined);
    await createNotification(env.DB, {
      userId: endRes.data.snapshot.host_user_id,
      roomId,
      kind: "MODERATION",
      title: "Livestream ended by moderator",
      body: "Your livestream room was terminated by platform administration.",
    }).catch(() => undefined);
    await writeAuditLog(env.DB, {
      actorUserId: adminUserId,
      action: "ADMIN_FORCE_END_ROOM",
      targetType: "room",
      targetId: roomId,
      metadata: { reason: "Terminated by platform moderator" },
    });

    return jsonResponse(request, env, 200, { room: endRes.data.snapshot }, requestId);
  }

  if (method === "GET" && path === "/api/v1/admin/reports") {
    const status = (url.searchParams.get("status") ?? "").trim().toUpperCase();
    const whereSql = status ? "WHERE status = ?" : "";
    const stmt = status
      ? env.DB.prepare(`SELECT * FROM reports ${whereSql} ORDER BY created_at DESC LIMIT 100`).bind(status)
      : env.DB.prepare("SELECT * FROM reports ORDER BY created_at DESC LIMIT 100");
    const rows = await stmt.all();
    return jsonResponse(request, env, 200, { reports: rows.results }, requestId);
  }

  if (method === "PATCH" && /^\/api\/v1\/admin\/reports\/[^/]+$/.test(path)) {
    const reportId = decodeURIComponent(path.split("/")[5]!);
    const body = await parseBody(request, ReviewReportBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }

    const existing = await env.DB.prepare("SELECT id FROM reports WHERE id = ?")
      .bind(reportId)
      .first<{ id: string }>();
    if (!existing) {
      return errorJson(request, env, 404, "REPORT_NOT_FOUND", "Report not found", requestId);
    }

    await env.DB.prepare(
      `UPDATE reports SET status = ?, reviewed_by = ?, resolution_note = ?, reviewed_at = ? WHERE id = ?`,
    )
      .bind(body.data.status, adminUserId, body.data.resolutionNote, Date.now(), reportId)
      .run();
    await writeAuditLog(env.DB, {
      actorUserId: adminUserId,
      action: "ADMIN_REVIEW_REPORT",
      targetType: "report",
      targetId: reportId,
      metadata: body.data,
    });
    return jsonResponse(request, env, 200, { id: reportId, status: body.data.status }, requestId);
  }

  if (method === "GET" && path === "/api/v1/admin/audit-logs") {
    const rows = await env.DB.prepare(
      "SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150",
    ).all();
    return jsonResponse(request, env, 200, { logs: rows.results }, requestId);
  }

  if (method === "GET" && path === "/api/v1/admin/guardrails") {
    const guardrails = await getOperationalGuardrails(env);
    return jsonResponse(request, env, 200, { guardrails }, requestId);
  }

  if (method === "PUT" && path === "/api/v1/admin/guardrails") {
    const body = await parseBody(request, UpdateGuardrailsBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    const current = await getOperationalGuardrails(env);
    const next = {
      admissionDisabled: body.data.admissionDisabled ?? current.admissionDisabled,
      maxActiveRooms: body.data.maxActiveRooms ?? current.maxActiveRooms,
      maxViewersPerRoom: body.data.maxViewersPerRoom ?? current.maxViewersPerRoom,
      maxStageCapacity: body.data.maxStageCapacity ?? current.maxStageCapacity,
      budgetWarningGb: body.data.budgetWarningGb ?? current.budgetWarningGb,
      budgetHardCapGb: body.data.budgetHardCapGb ?? current.budgetHardCapGb,
    };
    await Promise.all([
      env.CONFIG_KV.put("emergency:admission_disabled", next.admissionDisabled ? "true" : "false"),
      env.CONFIG_KV.put("ops:guardrails:v1", JSON.stringify(next)),
    ]);
    await writeAuditLog(env.DB, {
      actorUserId: adminUserId,
      action: "ADMIN_UPDATE_GUARDRAILS",
      targetType: "guardrails",
      targetId: "global",
      metadata: next,
    });
    return jsonResponse(request, env, 200, { guardrails: next }, requestId);
  }

  return errorJson(request, env, 404, "NOT_FOUND", "Admin route not found", requestId);
}
