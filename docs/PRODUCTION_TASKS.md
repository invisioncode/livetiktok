# Production Tasks Execution Backlog

**Last Updated:** 2026-12-13

| Priority | Task | Phase | Verification Criterion |
| :--- | :--- | :--- | :--- |
| **P0** | Install `expo-secure-store`, upgrade `storage.ts` & `AuthContext.tsx` (session restore + refresh rotation + URL validation + hide dev login in prod) | Phase 2 | `mobile typecheck`, Web bundle export, unit/integration verification of refresh rotation & URL validator |
| **P0** | Build `scripts/verify-deploy-config.mjs` checking `wrangler.jsonc`, secrets, URLs, CORS, and staging/prod isolation | Phase 3 | Script passes on `development` and deterministically catches placeholder/localhost/collision defects on `staging`/`production` |
| **P1** | Harden Worker `/health` (D1, KV, R2, SFU/TURN readiness flags), `/auth/refresh` rate limit, safe `POST /api/v1/admin/bootstrap`, and optional CF Access check | Phase 4 | Automated Workers runtime tests verify D1/KV/R2 `/health`, bootstrap one-time `ADMIN` creation, and `403` replay/self-escalation blocks |
| **P1** | Harden `apps/admin` and `apps/feasibility-web` (`VITE_API_BASE_URL`, no localhost/dev-login in prod, guardrails edit form, Pages deploy config) | Phase 5 | `build:admin` & `build:feasibility` pass with staging/prod env validation and zero dev/secret leaks |
| **P1** | Update `codemagic.yaml` & `docs/CODEMAGIC_SETUP.md` for `EXPO_PUBLIC_APP_ENV`, strict config checks, and non-Expo-Go native builds | Phase 6 | YAML parse + `expo prebuild --platform android --clean` + `mobile typecheck` pass |
| **P0** | Execute real Cloudflare Realtime SFU & TURN acceptance suite (`1 host + 5 guests + 20 viewers`, 2 rooms, network switch, physical Android + iOS) | Phase 7 | Captured `RTCStatsReport` + SFU egress telemetry meeting `docs/ACCEPTANCE_CRITERIA.md` (requires external creds + real devices) |
| **P2** | Complete Operations Runbook, Incident Response, D1 Backup/Rollback, Privacy & Store Release Checklists | Phase 8–9 | Complete documentation suite audited and updated with exact deploy commands |
