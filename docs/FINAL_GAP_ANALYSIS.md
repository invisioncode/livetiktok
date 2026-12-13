# Final Gap Analysis — LiveTikTok Production Readiness

**Audit Date:** 2026-12-13  
**Audited Directly From Source:** `apps/api`, `apps/mobile`, `apps/admin`, `apps/feasibility-web`, `packages/*`, `codemagic.yaml`, `docs/*`

---

## P0 — Critical Blockers (Must Fix Before Any Staging / Production Release)

| ID | Area | Observed Code / Environment Reality | Required Fix |
| :--- | :--- | :--- | :--- |
| **GAP-P0-01** | `apps/mobile/src/services/storage.ts` + `AuthContext.tsx` | Native iOS/Android uses `new Map()` in memory; closing the app erases `accessToken` and `refreshToken`. Furthermore, `AuthContext` only calls `/auth/refresh` inside `catch` of `getMe(accessToken)`, skipping refresh if `accessToken` is missing while `refreshToken` is present. | Integrate `expo-secure-store` on iOS/Android (keeping `localStorage` on web) for token persistence, run async hydration on boot, and always attempt refresh-token rotation when `refreshToken` exists and `accessToken` is missing or expired. |
| **GAP-P0-02** | `apps/mobile` API Config | `AuthContext.tsx` falls back silently to `"http://localhost:8787"` even in release builds if `EXPO_PUBLIC_API_BASE_URL` is unset. | Enforce strict `EXPO_PUBLIC_API_BASE_URL` validation (reject missing/localhost URLs in production builds; support explicit staging/production envs). |
| **GAP-P0-03** | `apps/api/wrangler.jsonc` & Cloudflare Account | All D1 `database_id` and KV `id` fields in `default`, `env.staging`, and `env.production` are `00000000-...`, `CORS_ALLOWED_ORIGINS` contains `.example` domains, and `wrangler whoami` reports not authenticated. | Create automated preflight config validator (`scripts/verify-deploy-config.mjs`) failing on placeholder IDs/hostnames/localhost/staging-in-prod collisions, update `wrangler.jsonc` guide, and run resource provisioning with user authorization. |
| **GAP-P0-04** | Staging Real Cloudflare SFU Proof | Local `.dev.vars` contains placeholder `SFU_APP_ID` / `SFU_APP_SECRET`; all 18 Workers tests use mocked `rtc.live.cloudflare.com` `fetch`. Real 6-publisher + 20-viewer + TURN relay proof has not executed yet. | Provide real Cloudflare SFU & TURN secrets and execute the Phase 7 real-media acceptance procedure & telemetry capture across physical Android & iPhone devices. |
| **GAP-P0-05** | Binary Mobile Builds & Store Signing | No `.apk`, `.aab`, or `.ipa` has been built yet because local workstation lacks Android SDK/JDK/macOS/Xcode and Codemagic/Apple/Google signing identities have not been connected. | Connect `invisioncode/livetiktok` in Codemagic, configure keystore & Apple Developer credentials, and verify actual `.apk` / `.aab` / `.ipa` artifacts. |

---

## P1 — High Severity Hardening & Functional Gaps

| ID | Area | Observed Code Reality | Required Fix |
| :--- | :--- | :--- | :--- |
| **GAP-P1-01** | `apps/api/src/index.ts` (`/health`) | `/health` currently checks only `d1Ok`; does not probe `CONFIG_KV`, `MEDIA_BUCKET` (R2), or boolean `sfuConfigured` / `turnConfigured` / `secretsConfigured` readiness. | Expand `/health` to verify D1, KV, R2, and config readiness cleanly (returning booleans + latency, zero secrets or account IDs). |
| **GAP-P1-02** | `apps/api` First Admin Bootstrap | In `staging`/`production`, `/api/v1/dev/token` is disabled (`404`) and `/auth/register` always sets `USER`. There is no safe path to provision the initial `ADMIN` user. | Add `POST /api/v1/admin/bootstrap` guarded by optional `ADMIN_BOOTSTRAP_SECRET` (constant-time compare) that works **only** when `0` active `ADMIN` users exist in D1, writing an immutable `audit_logs` entry. |
| **GAP-P1-03** | `apps/admin/src/App.tsx` | Hardcodes `"http://localhost:8787"`, renders `"Local Dev Admin Token (Dev Only)"` button even in production Vite builds, lacks a guardrails threshold edit form, and lacks Cloudflare Access verification support. | Read & validate `import.meta.env.VITE_API_BASE_URL`, gate dev login strictly behind `import.meta.env.DEV`, add full guardrails form UI (`maxActiveRooms`, `maxViewersPerRoom`, `maxStageCapacity`, `budgetWarningGb`, `budgetHardCapGb`), and support optional Cloudflare Access header verification (`CF_ACCESS_AUD` / header checks). |
| **GAP-P1-04** | `apps/feasibility-web/src/App.tsx` | Hardcodes `"http://localhost:8787"` and always exposes `Get Dev Token` UI. | Read `import.meta.env.VITE_API_BASE_URL` with env validation and gate dev-token UI appropriately for staging/production. |
| **GAP-P1-05** | `apps/api` Auth Rate Limits & `RoomDO` Health | `/api/v1/auth/refresh` lacks KV rate limiting; `requireAdminAuth` doesn't enforce optional Cloudflare Access header policy when configured in production. | Add rate limiting on `/api/v1/auth/refresh` and optional `REQUIRE_CF_ACCESS` policy on admin routes. |

---

## P2 — Operational Readiness & Release Governance Gaps

| ID | Area | Observed Reality | Required Fix |
| :--- | :--- | :--- | :--- |
| **GAP-P2-01** | Cloudflare Pages Deploy Docs | `docs/DEPLOYMENT.md` covers `apps/admin` deploy briefly, omits `apps/feasibility-web`, staging vs prod build env scripts, and Cloudflare Access Zero Trust policy config. | Add exact Pages deploy commands, env vars (`VITE_API_BASE_URL`), and Access policy setup for both web apps. |
| **GAP-P2-02** | Phase 7 & 8 Runbooks | Missing formal Real Media Telemetry collection procedure, Incident Runbook, Privacy Policy / App Store Review checklist, and Production Readiness sign-off sheet. | Create/update `docs/OPERATIONS_RUNBOOK.md`, `docs/REAL_MEDIA_ACCEPTANCE.md`, `docs/PRODUCTION_READINESS.md`, and release checklists. |
