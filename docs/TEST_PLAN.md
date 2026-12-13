# Test Plan & Verification Matrix

**Last Updated:** 2026-12-13

## Verification Tiers (Strict Separation)

| Tier | Runner & Environment | What It Proves | What It Cannot Prove |
| :--- | :--- | :--- | :--- |
| **Tier 1: Unit (`test:unit`)** | Vitest (`packages/media-protocol`) | Per-session FIFO SDP queue ordering, `attemptId` fencing, viewer policy track filtering, subscription delta diffing (`computeSubscriptionDelta`), `RTCStatsReport` normalization | DO SQLite atomicity, D1 queries, live WebRTC |
| **Tier 2: Workers Runtime (`test:workers`)** | Vitest + `@cloudflare/vitest-plugin` (Miniflare DO SQLite, D1 `0001_initial.sql`, R2, KV, mocked `rtc.live.cloudflare.com`) | `1+5` seat race atomicity, DO alarms, RBAC `403`, PBKDF2 auth & rotating sessions, R2 upload/retrieval, KV discovery cache, Admin RBAC/audit/guardrails, SFU delta sync & `RENEGOTIATION_PENDING`, `1+5` publishers + `20` viewers across `2` concurrent rooms | Real Cloudflare SFU edge latency, live ICE/STUN/TURN, mobile hardware codecs |
| **Tier 3: Build & CNG Validation** | `tsc --noEmit`, Vite build, `expo export`, `expo prebuild --clean --no-install` | Strict TypeScript across all 6 workspaces, web bundle integrity, Android native project manifest/permissions/Gradle autolinking, zero client secrets | Native Gradle/Xcode compilation, physical camera/audio routing |
| **Tier 4: Staging Real-Media & Device Soak** | Deployed/local API + real `SFU_APP_ID`/`SFU_APP_SECRET` + `scripts/staging-media-proof.mjs` + EAS Dev Builds on physical iPhone & Android | Real `1 host + 5 guests + 20 viewers` audio/video delivery, `RTCStatsReport`, cellular/Wi-Fi switching, Bluetooth/speaker routing | Requires staging Cloudflare SFU keys + EAS / physical devices |

## Phase 1–5 Automated Coverage Map
- `packages/media-protocol/test/media-protocol.test.ts` (9 tests)
- `apps/api/test/room-lifecycle-and-stage.test.ts` (4 tests)
- `apps/api/test/sfu-negotiation-and-faults.test.ts` (3 tests)
- `apps/api/test/security-and-chat-isolation.test.ts` (4 tests)
- `apps/api/test/sfu-delta-and-scale.test.ts` (2 tests — delta sync & 6 publishers + 20 viewers + 2 rooms)
- `apps/api/test/auth-d1-and-discovery.test.ts` (2 tests — D1 auth, R2 upload, discovery feed, invite notifications, blocking)
- `apps/api/test/admin-and-security-hardening.test.ts` (3 tests — admin RBAC, monitoring, force-end, suspend, guardrails, audit logs, CORS, body limit)
