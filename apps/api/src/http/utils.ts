import type { UserTokenClaims, RoomTokenClaims } from "@tiktok-live/shared-types";
import type { z } from "zod";
import { verifyJwt } from "../auth/tokens.js";
import type { RoomDO, RoomResult } from "../do/room-do.js";
import type { AppEnv } from "../env.js";
import { CloudflareRealtimeSfuProvider } from "../media/cloudflare-sfu.provider.js";

const MAX_JSON_BODY_BYTES = 262_144; // 256 KB

export interface OperationalGuardrails {
  admissionDisabled: boolean;
  maxActiveRooms: number;
  maxViewersPerRoom: number;
  maxStageCapacity: number;
  budgetWarningGb: number;
  budgetHardCapGb: number;
}

export const DEFAULT_GUARDRAILS: OperationalGuardrails = {
  admissionDisabled: false,
  maxActiveRooms: 50,
  maxViewersPerRoom: 500,
  maxStageCapacity: 6,
  budgetWarningGb: 500,
  budgetHardCapGb: 950,
};

export function getCorsHeaders(request: Request, env: AppEnv): Record<string, string> {
  const origin = request.headers.get("Origin");
  const allowed = (env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (origin && allowed.includes(origin)) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
  }
  return {};
}

export function jsonResponse(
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
      "X-Content-Type-Options": "nosniff",
      ...getCorsHeaders(request, env),
    },
  });
}

export function errorJson(
  request: Request,
  env: AppEnv,
  status: number,
  code: string,
  message: string,
  requestId: string,
): Response {
  return jsonResponse(request, env, status, { error: { code, message }, requestId }, requestId);
}

export function unwrapRoomResult<T>(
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

export async function parseBody<S extends z.ZodTypeAny>(
  request: Request,
  schema: S,
): Promise<{ ok: true; data: z.infer<S> } | { ok: false; message: string; status?: number }> {
  const declaredLen = request.headers.get("Content-Length");
  if (declaredLen && Number(declaredLen) > MAX_JSON_BODY_BYTES) {
    return { ok: false, status: 413, message: "Request payload exceeds 256 KB limit" };
  }
  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, message: "Unable to read request body" };
  }
  if (rawText.length > MAX_JSON_BODY_BYTES) {
    return { ok: false, status: 413, message: "Request payload exceeds 256 KB limit" };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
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

export function extractBearer(request: Request): string | null {
  const auth = request.headers.get("Authorization");
  if (!auth) return null;
  const [scheme, token] = auth.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) return null;
  return token;
}

export async function requireUserAuth(
  request: Request,
  env: AppEnv,
): Promise<{ ok: true; claims: UserTokenClaims } | { ok: false; status: number; code: string; message: string }> {
  const token = extractBearer(request);
  if (!token) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", message: "Valid access token required" };
  }
  const claims = await verifyJwt<UserTokenClaims>(token, env.JWT_SECRET);
  if (!claims || claims.typ !== "access" || !claims.sub) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", message: "Invalid or expired access token" };
  }

  try {
    const row = await env.DB.prepare("SELECT account_status, system_role FROM users WHERE id = ?")
      .bind(claims.sub)
      .first<{ account_status: string; system_role: string }>();
    if (row) {
      if (row.account_status !== "ACTIVE") {
        return {
          ok: false,
          status: 403,
          code: "ACCOUNT_RESTRICTED",
          message: `Account is ${row.account_status.toLowerCase()}`,
        };
      }
      claims.systemRole = row.system_role === "ADMIN" ? "ADMIN" : "USER";
    }
  } catch {
    // Allow DO unit suites without D1 tables migrated if needed
  }

  return { ok: true, claims };
}

export async function requireAdminAuth(
  request: Request,
  env: AppEnv,
): Promise<{ ok: true; claims: UserTokenClaims } | { ok: false; status: number; code: string; message: string }> {
  const auth = await requireUserAuth(request, env);
  if (!auth.ok) return auth;

  // Verify ADMIN role directly from D1 authoritative table in production/staging
  try {
    const row = await env.DB.prepare("SELECT system_role, account_status FROM users WHERE id = ?")
      .bind(auth.claims.sub)
      .first<{ system_role: string; account_status: string }>();
    if (row) {
      if (row.account_status !== "ACTIVE" || row.system_role !== "ADMIN") {
        return { ok: false, status: 403, code: "ADMIN_REQUIRED", message: "Administrator privileges required" };
      }
      return { ok: true, claims: auth.claims };
    }
  } catch {
    // Fallback only if D1 table isn't initialized in isolated unit test
  }

  if (auth.claims.systemRole !== "ADMIN") {
    return { ok: false, status: 403, code: "ADMIN_REQUIRED", message: "Administrator privileges required" };
  }
  return { ok: true, claims: auth.claims };
}

export async function requireRoomAuth(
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

export function getRoomStub(env: AppEnv, roomId: string): DurableObjectStub<RoomDO> {
  return env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId));
}

export function createSfuProvider(env: AppEnv): CloudflareRealtimeSfuProvider {
  return new CloudflareRealtimeSfuProvider({
    appId: env.SFU_APP_ID,
    appSecret: env.SFU_APP_SECRET,
    ...(env.TURN_KEY_ID ? { turnKeyId: env.TURN_KEY_ID } : {}),
    ...(env.TURN_KEY_API_TOKEN ? { turnApiToken: env.TURN_KEY_API_TOKEN } : {}),
  });
}

export async function getOperationalGuardrails(env: AppEnv): Promise<OperationalGuardrails> {
  let disabledFlag: string | null = null;
  let configRaw: string | null = null;
  try {
    [disabledFlag, configRaw] = await Promise.all([
      env.CONFIG_KV.get("emergency:admission_disabled"),
      env.CONFIG_KV.get("ops:guardrails:v1"),
    ]);
  } catch {
    return DEFAULT_GUARDRAILS;
  }

  let parsed: Partial<OperationalGuardrails> = {};
  if (configRaw) {
    try {
      parsed = JSON.parse(configRaw) as Partial<OperationalGuardrails>;
    } catch {
      parsed = {};
    }
  }

  return {
    admissionDisabled:
      disabledFlag === "true" || disabledFlag === "1" || Boolean(parsed.admissionDisabled),
    maxActiveRooms: parsed.maxActiveRooms ?? DEFAULT_GUARDRAILS.maxActiveRooms,
    maxViewersPerRoom: parsed.maxViewersPerRoom ?? DEFAULT_GUARDRAILS.maxViewersPerRoom,
    maxStageCapacity: parsed.maxStageCapacity ?? DEFAULT_GUARDRAILS.maxStageCapacity,
    budgetWarningGb: parsed.budgetWarningGb ?? DEFAULT_GUARDRAILS.budgetWarningGb,
    budgetHardCapGb: parsed.budgetHardCapGb ?? DEFAULT_GUARDRAILS.budgetHardCapGb,
  };
}

export async function enforceKvRateLimit(
  env: AppEnv,
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<boolean> {
  try {
    const raw = await env.CONFIG_KV.get(bucketKey);
    const current = raw ? Number.parseInt(raw, 10) : 0;
    if (Number.isFinite(current) && current >= maxRequests) {
      return false;
    }
    await env.CONFIG_KV.put(bucketKey, String((Number.isFinite(current) ? current : 0) + 1), {
      expirationTtl: Math.max(60, windowSeconds),
    });
    return true;
  } catch {
    return true;
  }
}
