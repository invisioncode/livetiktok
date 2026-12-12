# Security Architecture & Threat Controls

## 1. Credential & Secret Boundaries
- **Backend-Only Secrets:** `SFU_APP_ID`, `SFU_APP_SECRET`, `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`, `JWT_SECRET`, and `ROOM_TOKEN_SECRET` are stored solely in Wrangler Secrets (`.dev.vars` locally, never committed).
- **Zero Client Secrets:** Neither `apps/mobile`, `apps/feasibility-web`, nor `apps/admin` ever receives `SFU_APP_SECRET`, `TURN_KEY_API_TOKEN`, or Cloudflare API tokens.
- **Short-Lived Credentials:**
  - User access JWTs (`HMAC-SHA256`, `15m` TTL) + hashed D1 refresh sessions (`14d`).
  - Room access tokens (`5m` TTL) bound to `{ sub: userId, roomId, role, roomRevision }`.
  - TURN ICE credentials generated via `POST /turn/keys/:id/credentials/generate-ice-servers` with bounded TTL (`<= 3600s` default).

## 2. Authorization & Anti-IDOR Enforcement
- **Publish vs. Subscribe Separation:** `/media/publish/session` and `/media/publish/tracks` verify in `RoomDO` SQLite that the caller holds `HOST`, `CO_HOST`, or `GUEST` (`PROMOTING`/`ON_STAGE`) before issuing any SFU request. `VIEWER` callers receive `403`.
- **No Unrestricted SFU Proxy:** Clients cannot submit arbitrary `publisherSessionId` or `trackName` values to `/media/subscribe/tracks`; Workers pull the authorized track list directly from `RoomDO.getAuthorizedSubscriptions(userId)`.
- **Session Ownership:** `/media/sessions/:sessionId/renegotiate` and `/tracks/update` verify in `RoomDO` that `:sessionId` belongs to the authenticated `userId`.
- **Single-Use Invitation Nonces:** `guest_invitations` stores `SHA-256(nonce)` and `expires_at`; responding consumes the invitation atomically so replayed or expired invites fail (`403`/`409`).
- **Role Hierarchy:** `CO_HOST` cannot invoke `/end` (`403`); `MODERATOR` cannot publish or mutate stage seats without stage promotion; client-supplied role names are ignored everywhere.

## 3. Input Validation, Rate Limiting & Audit Logging
- All request bodies and WebSocket messages are validated with `zod` schemas.
- `RoomDO` enforces per-user chat rate limits (`5` messages / `5s`) without affecting media connections.
- CORS enforces `env.CORS_ALLOWED_ORIGINS` allowlist on API responses.
- Privileged actions (`endRoom`, `removeGuest`, `muteGuest`, `deleteChat`, admin actions) emit structured logs and (in Phase 2+) persistent D1 `audit_logs`.
