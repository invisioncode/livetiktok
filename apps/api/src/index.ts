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
        try {
          await env.DB.prepare("SELECT 1").first();
        } catch {
          d1Ok = false;
        }
        response = jsonResponse(
          request,
          env,
          200,
          { ok: true, environment: env.ENVIRONMENT, service: "tiktok-live-api", d1Ok },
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
