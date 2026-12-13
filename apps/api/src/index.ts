import { RoomDO } from "./do/room-do.js";
import type { AppEnv } from "./env.js";
import { errorJson, getCorsHeaders, jsonResponse } from "./http/utils.js";
import { SfuProviderError } from "./media/cloudflare-sfu.provider.js";
import { handleAdminRoutes } from "./routes/admin.routes.js";
import { handleAuthAndUserRoutes } from "./routes/auth.routes.js";
import { handleRoomRoutes } from "./routes/rooms.routes.js";

export { RoomDO };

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
        let d1Ok = true;
        let kvOk = true;
        let r2Ok = true;

        await Promise.all([
          env.DB.prepare("SELECT 1")
            .first()
            .catch(() => {
              d1Ok = false;
            }),
          env.CONFIG_KV.get("health:probe").catch(() => {
            kvOk = false;
          }),
          env.MEDIA_BUCKET.list({ limit: 1 }).catch(() => {
            r2Ok = false;
          }),
        ]);

        const isDev = env.ENVIRONMENT === "development" || env.ENVIRONMENT === "test";
        const sfuConfigured = Boolean(
          env.SFU_APP_ID &&
            env.SFU_APP_SECRET &&
            !/replace-with/i.test(env.SFU_APP_ID) &&
            !/replace-with/i.test(env.SFU_APP_SECRET),
        );
        const turnConfigured = Boolean(
          env.TURN_KEY_ID &&
            env.TURN_KEY_API_TOKEN &&
            !/replace-with/i.test(env.TURN_KEY_ID) &&
            !/replace-with/i.test(env.TURN_KEY_API_TOKEN),
        );
        const secretsConfigured = Boolean(
          env.JWT_SECRET &&
            env.ROOM_TOKEN_SECRET &&
            (isDev || (!/dev-only/i.test(env.JWT_SECRET) && !/dev-only/i.test(env.ROOM_TOKEN_SECRET))),
        );

        const bindingsHealthy = d1Ok && kvOk && r2Ok;
        response = jsonResponse(
          request,
          env,
          bindingsHealthy ? 200 : 503,
          {
            ok: bindingsHealthy,
            environment: env.ENVIRONMENT,
            service: "tiktok-live-api",
            checks: {
              d1: d1Ok,
              kv: kvOk,
              r2: r2Ok,
              sfuConfigured,
              turnConfigured,
              secretsConfigured,
            },
          },
          requestId,
        );
      } else {
        const handled =
          (await handleAuthAndUserRoutes(request, env, method, path, requestId)) ??
          (await handleAdminRoutes(request, env, ctx, method, path, requestId)) ??
          (await handleRoomRoutes(request, env, ctx, method, path, requestId));

        response = handled ?? errorJson(request, env, 404, "NOT_FOUND", "Route not found", requestId);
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
