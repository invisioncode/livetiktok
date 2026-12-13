# Security Audit Report

**Audit Date:** 2026-12-13  
**Scope:** `@tiktok-live/shared-types`, `@tiktok-live/media-protocol`, `@tiktok-live/api` (`RoomDO` + D1 + R2 + KV + SFU provider), `@tiktok-live/mobile`, `@tiktok-live/feasibility-web`, `@tiktok-live/admin`.

---

## 1. Audited Controls & Code Verification

| Control Area | Implementation Verified | Verification Evidence |
| :--- | :--- | :--- |
| **Credential & Secret Boundary** | `SFU_APP_SECRET`, `TURN_KEY_API_TOKEN`, `JWT_SECRET`, and `ROOM_TOKEN_SECRET` exist only in Worker `AppEnv` bindings and `.dev.vars` (gitignored). | Static regex scan confirms `0` occurrences in client workspaces (`apps/mobile`, `apps/feasibility-web`, `apps/admin`) and `dist/` bundles; runtime test in `security-and-chat-isolation.test.ts` asserts secrets never appear in JSON payloads. |
| **Password Hashing & Sessions** | User passwords hashed with Web Crypto `PBKDF2-SHA256` (`100,000` iterations, 16-byte random salt, constant-time verify). Refresh tokens stored only as `SHA-256` hashes in D1 `user_sessions` and rotated single-use. | `apps/api/test/auth-d1-and-discovery.test.ts` proves wrong-password `401` rejection and refresh token reuse rejection (`401`). |
| **Publish vs. Subscribe Separation** | `VIEWER` role defaults on `/join`. `/media/publish/session` and `/media/publish/tracks` check `RoomDO.authorizePublishSession` before invoking `rtc.live.cloudflare.com`. | `apps/api/test/security-and-chat-isolation.test.ts` proves `VIEWER` publish attempt returns `403` with `0` upstream SFU API calls. |
| **No Unrestricted SFU Proxy / Session Ownership** | `/media/subscribe/tracks` derives tracks solely from `RoomDO.planSubscriptionSync` (`resolveAuthorizedTracks`); `/renegotiate`, `/tracks/update`, and `DELETE /sessions/:id` enforce `session_ownership.user_id === roomUser.sub`. Cross-session mutations serialized with `lock_epoch` + `RENEGOTIATION_PENDING` fence. | Verified in `sfu-delta-and-scale.test.ts`. |
| **Cross-Room IDOR & Replay Protection** | `RoomTokenClaims` enforces `typ === "room"` and `claims.roomId === :roomId`. Stage invitations store `SHA-256(nonce)`, `expires_at`, and single-use status transitions. | `security-and-chat-isolation.test.ts` proves cross-room `401` and replayed invite nonce `409`. |
| **Admin Authorization & Account Suspension** | `/api/v1/admin/*` verifies JWT + live D1 lookup `system_role === 'ADMIN' AND account_status === 'ACTIVE'`. Mutating admin endpoints write immutable D1 `audit_logs` and revoke sessions on suspend/ban. | `admin-and-security-hardening.test.ts` proves unauthenticated `401`, non-admin `403`, suspended user `403`, and persisted `audit_logs`. |
| **Room Blocking & Chat Moderation Isolation** | Host/Co-Host/Moderator `POST /blocks` inserts into `RoomDO.blocked_users` + D1 `user_blocks`, demotes & closes SFU tracks if seated, closes live WebSockets (`4003`), and rejects future joins (`403`). Chat `429` throttling never disrupts active SFU media tracks. | Verified in `auth-d1-and-discovery.test.ts` and `security-and-chat-isolation.test.ts`. |
| **Input, Payload, Media Upload & CORS Validation** | Zod schemas validate all JSON and WebSocket payloads; `parseBody` rejects `> 256 KB` requests (`413`); R2 uploads restrict MIME to `image/{jpeg,png,webp}` (`<= 5 MB`); CORS checks explicit allowlist without wildcard fallback. | Verified in `admin-and-security-hardening.test.ts` and `auth-d1-and-discovery.test.ts`. |

---

## 2. Hardening Fixes Applied During This Audit
1. **Wildcard `"*"` CORS removed** from `apps/api/src/http/utils.ts` (`getCorsHeaders` matches explicit origins only).
2. **Authoritative D1 status/role check** added to `requireUserAuth` & `requireAdminAuth` so suspended/banned users cannot keep using short-lived access JWTs.
3. **KV Rate Limiting** added on `/api/v1/auth/register` (`15/min/IP`) and `/api/v1/auth/login` (`25/min/IP`) alongside `RoomDO` chat rate limiting (`5/5s`).
4. **256 KB JSON Body Limit (`413`)** enforced before `JSON.parse`.

## 3. Pre-Production Checklist (Remaining Operational Items)
- Put **Cloudflare Access** in front of the Admin Web origin in `staging` and `production`.
- Restrict `/api/v1/dev/token` (`ENVIRONMENT` must be `staging` or `production` in deployed envs — never `development`).
- Configure distinct high-entropy `JWT_SECRET` and `ROOM_TOKEN_SECRET` via `wrangler secret put` before any deployment.
