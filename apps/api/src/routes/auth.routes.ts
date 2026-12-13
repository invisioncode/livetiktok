import {
  CreateReportBodySchema,
  DevTokenBodySchema,
  LoginBodySchema,
  RefreshBodySchema,
  RegisterBodySchema,
  UpdateProfileBodySchema,
} from "@tiktok-live/shared-types";
import { hashPassword, verifyPassword } from "../auth/password.js";
import {
  generateOpaqueNonce,
  sha256Hex,
  signUserAccessToken,
} from "../auth/tokens.js";
import {
  createRefreshSession,
  createRegisteredUser,
  ensureShadowUser,
  findUserByIdentifier,
  getUserProfile,
  revokeRefreshSession,
  rotateRefreshSession,
  updateUserProfile,
} from "../db/repository.js";
import type { AppEnv } from "../env.js";
import {
  enforceKvRateLimit,
  errorJson,
  getCorsHeaders,
  jsonResponse,
  parseBody,
  requireUserAuth,
} from "../http/utils.js";

const REFRESH_TTL_SECONDS = 14 * 24 * 60 * 60;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function handleAuthAndUserRoutes(
  request: Request,
  env: AppEnv,
  method: string,
  path: string,
  requestId: string,
): Promise<Response | null> {
  if (method === "POST" && path === "/api/v1/dev/token") {
    if (env.ENVIRONMENT !== "development" && env.ENVIRONMENT !== "test") {
      return errorJson(request, env, 404, "NOT_FOUND", "Route not found", requestId);
    }
    const body = await parseBody(request, DevTokenBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }
    try {
      await ensureShadowUser(env.DB, {
        userId: body.data.userId,
        displayName: body.data.displayName,
        systemRole: body.data.systemRole,
      });
    } catch {
      // Allow isolated DO tests where D1 schema isn't seeded
    }
    const accessToken = await signUserAccessToken(
      {
        userId: body.data.userId,
        displayName: body.data.displayName,
        systemRole: body.data.systemRole,
      },
      env.JWT_SECRET,
    );
    return jsonResponse(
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

  if (method === "POST" && path === "/api/v1/auth/register") {
    const clientIp = request.headers.get("CF-Connecting-IP") ?? "local";
    const allowed = await enforceKvRateLimit(env, `rl:reg:${clientIp}:${Math.floor(Date.now() / 60_000)}`, 15, 120);
    if (!allowed) {
      return errorJson(request, env, 429, "RATE_LIMITED", "Too many registration attempts", requestId);
    }

    const body = await parseBody(request, RegisterBodySchema);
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
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/unique/i.test(msg)) {
        return errorJson(request, env, 409, "USER_EXISTS", "Username or email is already registered", requestId);
      }
      throw err;
    }

    const refreshToken = generateOpaqueNonce(32);
    await createRefreshSession(env.DB, {
      sessionId: crypto.randomUUID(),
      userId,
      refreshTokenHash: await sha256Hex(refreshToken),
      userAgent: request.headers.get("User-Agent"),
      ttlSeconds: REFRESH_TTL_SECONDS,
    });

    const accessToken = await signUserAccessToken(
      { userId, displayName: body.data.displayName, systemRole: "USER" },
      env.JWT_SECRET,
    );
    const profile = await getUserProfile(env.DB, userId);

    return jsonResponse(
      request,
      env,
      201,
      { accessToken, refreshToken, user: profile },
      requestId,
    );
  }

  if (method === "POST" && path === "/api/v1/auth/login") {
    const clientIp = request.headers.get("CF-Connecting-IP") ?? "local";
    const allowed = await enforceKvRateLimit(env, `rl:login:${clientIp}:${Math.floor(Date.now() / 60_000)}`, 25, 120);
    if (!allowed) {
      return errorJson(request, env, 429, "RATE_LIMITED", "Too many login attempts", requestId);
    }

    const body = await parseBody(request, LoginBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }

    const record = await findUserByIdentifier(env.DB, body.data.identifier);
    if (!record || record.password_hash === "dev_token_only") {
      return errorJson(request, env, 401, "INVALID_CREDENTIALS", "Invalid username/email or password", requestId);
    }

    const valid = await verifyPassword(body.data.password, record.password_hash);
    if (!valid) {
      return errorJson(request, env, 401, "INVALID_CREDENTIALS", "Invalid username/email or password", requestId);
    }

    if (record.account_status !== "ACTIVE") {
      return errorJson(
        request,
        env,
        403,
        "ACCOUNT_RESTRICTED",
        `Account is ${record.account_status.toLowerCase()}`,
        requestId,
      );
    }

    const refreshToken = generateOpaqueNonce(32);
    await createRefreshSession(env.DB, {
      sessionId: crypto.randomUUID(),
      userId: record.id,
      refreshTokenHash: await sha256Hex(refreshToken),
      userAgent: request.headers.get("User-Agent"),
      ttlSeconds: REFRESH_TTL_SECONDS,
    });

    const accessToken = await signUserAccessToken(
      {
        userId: record.id,
        displayName: record.display_name,
        systemRole: record.system_role,
      },
      env.JWT_SECRET,
    );

    return jsonResponse(
      request,
      env,
      200,
      {
        accessToken,
        refreshToken,
        user: {
          user_id: record.id,
          username: record.username,
          display_name: record.display_name,
          avatar_url: record.avatar_url,
          bio: record.bio,
          account_status: record.account_status,
          system_role: record.system_role,
          created_at: record.created_at,
        },
      },
      requestId,
    );
  }

  if (method === "POST" && path === "/api/v1/auth/refresh") {
    const clientIp = request.headers.get("CF-Connecting-IP") ?? "local";
    const allowed = await enforceKvRateLimit(
      env,
      `rl:refresh:${clientIp}:${Math.floor(Date.now() / 60_000)}`,
      30,
      120,
    );
    if (!allowed) {
      return errorJson(request, env, 429, "RATE_LIMITED", "Too many token refresh attempts", requestId);
    }

    const body = await parseBody(request, RefreshBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }

    const oldHash = await sha256Hex(body.data.refreshToken);
    const nextRefresh = generateOpaqueNonce(32);
    const rotated = await rotateRefreshSession(env.DB, {
      oldTokenHash: oldHash,
      newSessionId: crypto.randomUUID(),
      newTokenHash: await sha256Hex(nextRefresh),
      userAgent: request.headers.get("User-Agent"),
      ttlSeconds: REFRESH_TTL_SECONDS,
    });
    if (!rotated) {
      return errorJson(request, env, 401, "INVALID_REFRESH_TOKEN", "Session expired or revoked", requestId);
    }

    const profile = await getUserProfile(env.DB, rotated.userId);
    if (!profile || profile.account_status !== "ACTIVE") {
      return errorJson(request, env, 403, "ACCOUNT_RESTRICTED", "Account is not active", requestId);
    }

    const accessToken = await signUserAccessToken(
      {
        userId: profile.user_id,
        displayName: profile.display_name,
        systemRole: profile.system_role,
      },
      env.JWT_SECRET,
    );

    return jsonResponse(
      request,
      env,
      200,
      { accessToken, refreshToken: nextRefresh, user: profile },
      requestId,
    );
  }

  if (method === "POST" && path === "/api/v1/auth/logout") {
    const body = await parseBody(request, RefreshBodySchema);
    if (body.ok) {
      await revokeRefreshSession(env.DB, await sha256Hex(body.data.refreshToken));
    }
    return jsonResponse(request, env, 200, { ok: true }, requestId);
  }

  if (method === "GET" && path === "/api/v1/auth/me") {
    const auth = await requireUserAuth(request, env);
    if (!auth.ok) return errorJson(request, env, auth.status, auth.code, auth.message, requestId);

    const profile = await getUserProfile(env.DB, auth.claims.sub).catch(() => null);
    return jsonResponse(
      request,
      env,
      200,
      {
        user: profile ?? {
          user_id: auth.claims.sub,
          username: auth.claims.sub,
          display_name: auth.claims.displayName,
          avatar_url: null,
          bio: "",
          account_status: "ACTIVE",
          system_role: auth.claims.systemRole,
          created_at: auth.claims.iat * 1000,
        },
      },
      requestId,
    );
  }

  if (method === "PUT" && path === "/api/v1/users/me/profile") {
    const auth = await requireUserAuth(request, env);
    if (!auth.ok) return errorJson(request, env, auth.status, auth.code, auth.message, requestId);
    const body = await parseBody(request, UpdateProfileBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }

    const updated = await updateUserProfile(env.DB, {
      userId: auth.claims.sub,
      ...(body.data.displayName !== undefined ? { displayName: body.data.displayName } : {}),
      ...(body.data.bio !== undefined ? { bio: body.data.bio } : {}),
      ...(body.data.avatarUrl !== undefined ? { avatarUrl: body.data.avatarUrl } : {}),
    });
    if (!updated) {
      return errorJson(request, env, 404, "USER_NOT_FOUND", "User profile not found", requestId);
    }
    return jsonResponse(request, env, 200, { user: updated }, requestId);
  }

  if (method === "POST" && path === "/api/v1/media/upload") {
    const auth = await requireUserAuth(request, env);
    if (!auth.ok) return errorJson(request, env, auth.status, auth.code, auth.message, requestId);

    const contentType = (request.headers.get("Content-Type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
    const ext = ALLOWED_MIME_EXT[contentType];
    if (!ext) {
      return errorJson(
        request,
        env,
        415,
        "UNSUPPORTED_MEDIA_TYPE",
        "Only image/jpeg, image/png, and image/webp are allowed",
        requestId,
      );
    }

    const bytes = await request.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_BYTES) {
      return errorJson(
        request,
        env,
        413,
        "PAYLOAD_TOO_LARGE",
        "Image upload must be between 1 byte and 5 MB",
        requestId,
      );
    }

    const url = new URL(request.url);
    const kind = url.searchParams.get("kind") === "cover" ? "covers" : "avatars";
    const key = `${kind}/${auth.claims.sub}/${crypto.randomUUID()}.${ext}`;
    await env.MEDIA_BUCKET.put(key, bytes, {
      httpMetadata: { contentType },
      customMetadata: { uploadedBy: auth.claims.sub },
    });

    return jsonResponse(
      request,
      env,
      201,
      { key, url: `/api/v1/media/objects/${key}` },
      requestId,
    );
  }

  if (method === "GET" && path.startsWith("/api/v1/media/objects/")) {
    const key = decodeURIComponent(path.slice("/api/v1/media/objects/".length));
    if (!key || key.includes("..")) {
      return errorJson(request, env, 400, "INVALID_KEY", "Invalid media key", requestId);
    }
    const obj = await env.MEDIA_BUCKET.get(key);
    if (!obj) {
      return errorJson(request, env, 404, "OBJECT_NOT_FOUND", "Media object not found", requestId);
    }
    return new Response(obj.body, {
      status: 200,
      headers: {
        "Content-Type": obj.httpMetadata?.contentType ?? "application/octet-stream",
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        ...getCorsHeaders(request, env),
      },
    });
  }

  if (method === "GET" && path === "/api/v1/notifications") {
    const auth = await requireUserAuth(request, env);
    if (!auth.ok) return errorJson(request, env, auth.status, auth.code, auth.message, requestId);

    const rows = await env.DB.prepare(
      `SELECT id, user_id, room_id, kind, title, body, payload_json, read_at, created_at
       FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
    )
      .bind(auth.claims.sub)
      .all();
    return jsonResponse(request, env, 200, { notifications: rows.results }, requestId);
  }

  if (method === "POST" && /^\/api\/v1\/notifications\/[^/]+\/read$/.test(path)) {
    const auth = await requireUserAuth(request, env);
    if (!auth.ok) return errorJson(request, env, auth.status, auth.code, auth.message, requestId);
    const notifId = decodeURIComponent(path.split("/")[4]!);
    await env.DB.prepare("UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?")
      .bind(Date.now(), notifId, auth.claims.sub)
      .run();
    return jsonResponse(request, env, 200, { ok: true }, requestId);
  }

  if (method === "POST" && path === "/api/v1/reports") {
    const auth = await requireUserAuth(request, env);
    if (!auth.ok) return errorJson(request, env, auth.status, auth.code, auth.message, requestId);
    const body = await parseBody(request, CreateReportBodySchema);
    if (!body.ok) {
      return errorJson(request, env, body.status ?? 400, "VALIDATION_ERROR", body.message, requestId);
    }

    const reportId = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO reports (id, reporter_user_id, target_user_id, room_id, reason, details, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?)`,
    )
      .bind(
        reportId,
        auth.claims.sub,
        body.data.targetUserId ?? null,
        body.data.roomId ?? null,
        body.data.reason,
        body.data.details,
        Date.now(),
      )
      .run();
    return jsonResponse(request, env, 201, { reportId, status: "OPEN" }, requestId);
  }

  return null;
}
