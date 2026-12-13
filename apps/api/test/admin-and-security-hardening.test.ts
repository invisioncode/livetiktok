import { env, SELF } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index.js";
import type { AppEnv } from "../src/env.js";
import { applyTestMigrations, createRoom, getDevToken, joinRoom, mockSfuFetch, publishSampleStageMedia } from "./helpers.js";

describe("Phase 4/5 Admin RBAC, Moderation, Guardrails & Security Hardening", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
    await env.CONFIG_KV.delete("emergency:admission_disabled");
    await env.CONFIG_KV.delete("ops:guardrails:v1");
    await env.CONFIG_KV.delete("discovery:live:v1");
    mockSfuFetch();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("blocks non-admin callers with 403 and protects all /api/v1/admin/* endpoints", async () => {
    const unauth = await SELF.fetch("http://localhost/api/v1/admin/overview");
    expect(unauth.status).toBe(401);

    const regularUser = await getDevToken("regular-1", "Regular User", "USER");
    const forbidden = await SELF.fetch("http://localhost/api/v1/admin/overview", {
      headers: { Authorization: `Bearer ${regularUser}` },
    });
    expect(forbidden.status).toBe(403);
  });

  it("allows ADMIN to monitor rooms, suspend users, resolve reports, toggle guardrails, force-end rooms & log audits", async () => {
    const adminToken = await getDevToken("admin-1", "Ops Admin", "ADMIN");
    const hostToken = await getDevToken("host-adm", "Host Adm", "USER");
    const viewerToken = await getDevToken("viewer-adm", "Viewer Adm", "USER");

    const { room, roomToken } = await createRoom(hostToken, "Monitored Live", 6);
    await publishSampleStageMedia(room.room_id, roomToken, "hadm");
    await joinRoom(viewerToken, room.room_id);

    // Viewer submits abuse report
    const repRes = await SELF.fetch("http://localhost/api/v1/reports", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        roomId: room.room_id,
        targetUserId: "host-adm",
        reason: "Policy check",
        details: "Testing report flow",
      }),
    });
    expect(repRes.status).toBe(201);
    const { reportId } = (await repRes.json()) as { reportId: string };

    // Admin overview reflects real counts
    const ovRes = await SELF.fetch("http://localhost/api/v1/admin/overview", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(ovRes.status).toBe(200);
    const ovJson = (await ovRes.json()) as {
      metrics: { activeRooms: number; activeViewers: number; openReports: number };
    };
    expect(ovJson.metrics.activeRooms).toBe(1);
    expect(ovJson.metrics.openReports).toBe(1);

    // Admin resolves report
    const revRep = await SELF.fetch(`http://localhost/api/v1/admin/reports/${reportId}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "RESOLVED", resolutionNote: "Reviewed by ops" }),
    });
    expect(revRep.status).toBe(200);

    // Admin force-ends room
    const forceEnd = await SELF.fetch(`http://localhost/api/v1/admin/rooms/${room.room_id}/force-end`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(forceEnd.status).toBe(200);
    const endJson = (await forceEnd.json()) as { room: { room_status: string } };
    expect(endJson.room.room_status).toBe("ENDED");

    // Admin suspends user -> blocked from subsequent authenticated requests (403 ACCOUNT_RESTRICTED)
    const suspRes = await SELF.fetch("http://localhost/api/v1/admin/users/viewer-adm/status", {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ accountStatus: "SUSPENDED", reason: "Abuse" }),
    });
    expect(suspRes.status).toBe(200);

    const blockedAfterSuspend = await SELF.fetch("http://localhost/api/v1/rooms", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Should fail" }),
    });
    expect(blockedAfterSuspend.status).toBe(403);

    // Admin turns on emergency admission kill-switch via guardrails
    const guardRes = await SELF.fetch("http://localhost/api/v1/admin/guardrails", {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ admissionDisabled: true, maxActiveRooms: 5 }),
    });
    expect(guardRes.status).toBe(200);

    const blockedByKillSwitch = await SELF.fetch("http://localhost/api/v1/rooms", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hostToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Paused by kill switch" }),
    });
    expect(blockedByKillSwitch.status).toBe(503);

    // Immutable audit logs recorded for every admin mutation
    const auditRes = await SELF.fetch("http://localhost/api/v1/admin/audit-logs", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(auditRes.status).toBe(200);
    const auditJson = (await auditRes.json()) as { logs: Array<{ action: string }> };
    const actions = auditJson.logs.map((l) => l.action);
    expect(actions).toContain("ADMIN_REVIEW_REPORT");
    expect(actions).toContain("ADMIN_FORCE_END_ROOM");
    expect(actions).toContain("ADMIN_UPDATE_USER_STATUS");
    expect(actions).toContain("ADMIN_UPDATE_GUARDRAILS");
  });

  it("enforces strict CORS allowlist and 256 KB body limit", async () => {
    const corsRes = await SELF.fetch("http://localhost/health", {
      headers: { Origin: "https://evil.attacker.example" },
    });
    expect(corsRes.headers.get("Access-Control-Allow-Origin")).toBeNull();

    const okCors = await SELF.fetch("http://localhost/health", {
      headers: { Origin: "http://localhost:5174" },
    });
    expect(okCors.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:5174");

    const huge = "x".repeat(300_000);
    const bigRes = await SELF.fetch("http://localhost/api/v1/dev/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "u", displayName: huge }),
    });
    expect(bigRes.status).toBe(413);
  });

  it("reports D1/KV/R2/SFU/TURN health booleans without leaking secrets, enforces production dev-token block, and runs safe one-time admin bootstrap", async () => {
    await env.DB.prepare("UPDATE users SET deleted_at = ? WHERE system_role = 'ADMIN'").bind(Date.now()).run();
    const healthRes = await SELF.fetch("http://localhost/health");
    expect(healthRes.status).toBe(200);
    const healthText = await healthRes.text();
    expect(healthText).not.toContain("test-sfu-secret-never-leak");
    expect(healthText).not.toContain("test-turn-secret-never-leak");
    const healthJson = JSON.parse(healthText) as {
      ok: boolean;
      checks: {
        d1: boolean;
        kv: boolean;
        r2: boolean;
        sfuConfigured: boolean;
        turnConfigured: boolean;
        secretsConfigured: boolean;
      };
    };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.checks).toEqual({
      d1: true,
      kv: true,
      r2: true,
      sfuConfigured: true,
      turnConfigured: true,
      secretsConfigured: true,
    });

    // Simulate production Worker environment directly
    const prodEnv: AppEnv = {
      ...(env as unknown as AppEnv),
      ENVIRONMENT: "production",
      ADMIN_BOOTSTRAP_SECRET: "prod-bootstrap-secret-xyz-123",
      REQUIRE_CF_ACCESS: "true",
    };
    const fakeCtx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as unknown as ExecutionContext;

    // 1. /dev/token MUST return 404 in production
    const prodDevAttempt = await worker.fetch(
      new Request("https://api.example/api/v1/dev/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: "attacker", displayName: "Attacker", systemRole: "ADMIN" }),
      }),
      prodEnv,
      fakeCtx,
    );
    expect(prodDevAttempt.status).toBe(404);

    // 2. CF Access header required when REQUIRE_CF_ACCESS=true
    const noCfHeader = await worker.fetch(
      new Request("https://api.example/api/v1/admin/overview"),
      prodEnv,
      fakeCtx,
    );
    expect(noCfHeader.status).toBe(403);

    // 3. One-time ADMIN bootstrap succeeds with valid bootstrap secret + CF Access header, then locks permanently
    const bootWrong = await worker.fetch(
      new Request("https://api.example/api/v1/admin/bootstrap", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Cf-Access-Authenticated-User-Email": "ops@livetiktok.app",
          "X-Admin-Bootstrap-Secret": "wrong-secret",
        },
        body: JSON.stringify({
          username: "rootadmin",
          email: "rootadmin@livetiktok.app",
          password: "VeryStrongAdminPassword#2026",
          displayName: "Root Admin",
        }),
      }),
      prodEnv,
      fakeCtx,
    );
    expect(bootWrong.status).toBe(403);

    const bootOk = await worker.fetch(
      new Request("https://api.example/api/v1/admin/bootstrap", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Cf-Access-Authenticated-User-Email": "ops@livetiktok.app",
          "X-Admin-Bootstrap-Secret": "prod-bootstrap-secret-xyz-123",
        },
        body: JSON.stringify({
          username: "rootadmin",
          email: "rootadmin@livetiktok.app",
          password: "VeryStrongAdminPassword#2026",
          displayName: "Root Admin",
        }),
      }),
      prodEnv,
      fakeCtx,
    );
    expect(bootOk.status).toBe(201);

    // Second bootstrap attempt MUST fail 409 ADMIN_ALREADY_EXISTS
    const bootReplay = await worker.fetch(
      new Request("https://api.example/api/v1/admin/bootstrap", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Cf-Access-Authenticated-User-Email": "ops@livetiktok.app",
          "X-Admin-Bootstrap-Secret": "prod-bootstrap-secret-xyz-123",
        },
        body: JSON.stringify({
          username: "secondadmin",
          email: "second@livetiktok.app",
          password: "VeryStrongAdminPassword#2026",
          displayName: "Second Admin",
        }),
      }),
      prodEnv,
      fakeCtx,
    );
    expect(bootReplay.status).toBe(409);
  });
});
