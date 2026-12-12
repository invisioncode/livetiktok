# Implementation Plan & Multi-Agent Worktree Strategy

## Phased Delivery Roadmap

1. **Phase 0 — Repository & Environment Audit:** Monorepo setup, strict TypeScript, governance docs (`PROJECT_STATUS.md`, `ARCHITECTURE.md`, `TECHNICAL_DECISIONS.md`, `IMPLEMENTATION_PLAN.md`, `TEST_PLAN.md`, `COST_MODEL.md`, `SECURITY.md`), skills reuse.
2. **Phase 1 — Technical Feasibility Proof (Media First):** `shared-types`, `media-protocol`, Workers API + `RoomDO` + `CloudflareRealtimeSfuProvider`, browser WebRTC harness (`apps/feasibility-web`), and Expo Dev Build starter (`apps/mobile`) proving 6 real publishers + 20 viewers + multi-room + invite/request/remove/reconnect + serialized negotiation.
3. **Phase 2 — Backend Foundation:** D1 migrations (14 normalized tables), user auth/sessions/profiles, R2 uploads, KV discovery cache, room persistence, moderation/reports/notifications/audit logs.
4. **Phase 3 — Production Media Engine:** Full SFU fault recovery, TURN credential rotation, active-speaker RID switching, alarm-driven stale track pruning.
5. **Phase 4 — Mobile Application (`apps/mobile`):** All 8 primary Expo Router screens wired to live APIs + real WebRTC + iOS/Android audio routing.
6. **Phase 5 — Admin Dashboard (`apps/admin`):** Protected React + Vite + TypeScript admin SPA for users, live rooms, reports, moderation, audit logs, usage metrics, and KV kill-switch.
7. **Phase 6 — Integration & Load Testing:** Multi-room, network switching, security/IDOR negative suite, physical iOS & Android tests, `workers-profiling`.
8. **Phase 7 — Deployment Preparation:** Staging/prod Wrangler envs, D1 backup/rollback runbook, EAS build profiles, Admin deploy config.

## Multi-Agent Worktree Ownership Matrix (Part 12)

| Agent | Worktree | Owned Paths | Merge Gate |
| :--- | :--- | :--- | :--- |
| **AGENT 1 (Architect)** | `main` | `docs/`, `packages/shared-types/`, `packages/media-protocol/` | `typecheck` + `test:unit` + contract freeze |
| **AGENT 2 (Backend)** | `wt-backend` | `packages/db/`, `apps/api/src/{auth,users,rooms,discovery,moderation,notifications,reports,admin}/` | `typecheck` + `test:workers` |
| **AGENT 3 (Media Engine)** | `wt-media` | `apps/api/src/{media,do}/`, `packages/media-protocol/` | `typecheck` + `test:workers` + SFU fault tests |
| **AGENT 4 (Mobile)** | `wt-mobile` | `apps/mobile/` | `typecheck` + Expo Dev Build + device `getStats()` |
| **AGENT 5 (Admin & QA)** | `wt-admin-qa` | `apps/admin/`, `tests/` | `build:admin` + `test:security` + load suite |
