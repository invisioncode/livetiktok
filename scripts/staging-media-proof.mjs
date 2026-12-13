#!/usr/bin/env node
/**
 * Live Staging SFU Verification Probe (Cloudflare Realtime SFU)
 *
 * Preconditions:
 *   - Real deployed or `wrangler dev` API running at API_BASE_URL (default http://localhost:8787)
 *   - Real SFU_APP_ID & SFU_APP_SECRET configured on the target API (NOT placeholder strings)
 *   - Fails fast if placeholder credentials or HTTP 404/401 from rtc.live.cloudflare.com are detected.
 */

const apiBaseUrl = (process.env.API_BASE_URL ?? "http://localhost:8787").replace(/\/+$/, "");

async function reqJson(path, init = {}) {
  const res = await fetch(`${apiBaseUrl}${path}`, init);
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  return { ok: res.ok, status: res.status, data };
}

async function main() {
  console.log(`[staging-media-proof] Checking API health at ${apiBaseUrl}...`);
  const health = await reqJson("/health");
  if (!health.ok) {
    console.error("API health check failed:", health);
    process.exit(1);
  }

  const login = await reqJson("/api/v1/dev/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: "staging-probe-host", displayName: "Staging Probe Host" }),
  });
  if (!login.ok || !login.data.accessToken) {
    console.error("Failed to get dev token (or use real /api/v1/auth/login credentials):", login);
    process.exit(1);
  }

  const roomRes = await reqJson("/api/v1/rooms", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${login.data.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: "Staging SFU Probe", stageCapacity: 6 }),
  });
  if (!roomRes.ok || !roomRes.data.roomToken) {
    console.error("Create room failed:", roomRes);
    process.exit(1);
  }

  const { room, roomToken } = roomRes.data;
  const sessRes = await reqJson(`/api/v1/rooms/${room.room_id}/media/publish/session`, {
    method: "POST",
    headers: { Authorization: `Bearer ${roomToken}` },
  });

  if (!sessRes.ok) {
    console.error("[BLOCKED] Live Cloudflare SFU session creation failed:", sessRes.status, sessRes.data);
    console.error("Verify real SFU_APP_ID and SFU_APP_SECRET in apps/api/.dev.vars or staging Worker secrets.");
    await reqJson(`/api/v1/rooms/${room.room_id}/end`, {
      method: "POST",
      headers: { Authorization: `Bearer ${roomToken}` },
    });
    process.exit(2);
  }

  console.log("[PASS] Live Cloudflare Realtime SFU allocated session:", sessRes.data.sessionId);
  await reqJson(`/api/v1/rooms/${room.room_id}/media/sessions/${sessRes.data.sessionId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${roomToken}` },
  });
  await reqJson(`/api/v1/rooms/${room.room_id}/end`, {
    method: "POST",
    headers: { Authorization: `Bearer ${roomToken}` },
  });
  console.log("[PASS] Cleanup complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
