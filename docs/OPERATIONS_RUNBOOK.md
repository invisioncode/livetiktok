# Production Operations, Reliability & Compliance Runbook (Phase 8)

**Last Updated:** 2026-12-13  
**Scope:** Cloudflare Workers + `RoomDO` (SQLite Durable Objects) + D1 + KV + R2 + Realtime SFU + Cloudflare Pages Admin/Feasibility + Codemagic Mobile Releases (`com.livetiktok.app`).

---

## 1. D1 Backup & Migration Safety

### Pre-Migration Checklist
1. Inspect every new SQL file in [apps/api/migrations/](file:///e:/tiktok/apps/api/migrations) before running against `staging` or `production`.
2. Prefer additive migrations (`ALTER TABLE ... ADD COLUMN`, new tables/indexes). Never run destructive `DROP TABLE` or `DROP COLUMN` without an explicit maintenance plan and dual-read period.
3. Always export a remote D1 snapshot immediately before migrating:
   ```powershell
   $ts = Get-Date -Format "yyyyMMdd-HHmmss"
   npx --workspace=@tiktok-live/api wrangler d1 export tiktok-live-db-production --remote --output="backup-prod-$ts.sql" --env production
   ```
4. Apply migration to `staging` first, verify `GET /health` + smoke tests, then promote to `production`:
   ```powershell
   npx --workspace=@tiktok-live/api wrangler d1 migrations apply tiktok-live-db-production --remote --env production
   ```

### D1 Restore & Time Travel
- If a migration corrupts data or drops rows:
  ```powershell
  npx --workspace=@tiktok-live/api wrangler d1 time-travel info tiktok-live-db-production --env production
  npx --workspace=@tiktok-live/api wrangler d1 time-travel restore tiktok-live-db-production --timestamp="<RFC3339_BEFORE_MIGRATION>" --env production
  ```
- Keep exported `.sql` backups securely outside Git in restricted ops storage (they contain user email hashes/audit data).

---

## 2. Code Rollback Procedures

### Worker & `RoomDO` (`apps/api`)
```powershell
npx --workspace=@tiktok-live/api wrangler deployments list --env production
npx --workspace=@tiktok-live/api wrangler rollback --env production
```
> **Note:** Durable Object storage migrations cannot be arbitrarily reversed once classes are renamed/deleted. Always ship code rollback compatible with existing `RoomDO` SQLite tables.

### Admin & Feasibility Frontends (Cloudflare Pages)
- In Cloudflare Dashboard -> **Workers & Pages** -> `<project>` -> **Deployments**, click **Rollback to this deployment** on the last verified build.
- Mobile OTA note: Because `react-native-webrtc` native bindings are baked into the binary, native changes require building/shipping a new APK/AAB/IPA via Codemagic and Play Console / App Store Connect.

---

## 3. Cloudflare Observability & Diagnostics

### Live Log Streaming & Correlation
Every API response logs structured JSON (`ts`, `requestId`, `method`, `path`, `status`, `durationMs`) and sets `X-Request-Id`.
```powershell
npx --workspace=@tiktok-live/api wrangler tail --env production --format=pretty
```

### Health Probe Monitoring
Configure an external uptime monitor (Cloudflare Health Checks or Better Stack) against:
- `GET https://<API_HOST>/health`
Expected HTTP `200`:
```json
{
  "ok": true,
  "checks": {
    "d1": true,
    "kv": true,
    "r2": true,
    "sfuConfigured": true,
    "turnConfigured": true,
    "secretsConfigured": true
  }
}
```
Any HTTP `503` alerts on-call immediately (no secrets or raw error stacks are exposed publicly).

### Key Operational Metrics to Track Weekly
1. **Workers & Durable Objects:** `5xx` rate, Durable Object SQLite error count, WebSocket disconnect spikes.
2. **SFU & TURN:** Cloudflare Realtime Dashboard -> Egress GB/day, session creation error rate (`502 SFU_UPSTREAM_ERROR`), TURN relay percentage.
3. **Auth & Security:** Rate limit `429` spikes on `/api/v1/auth/login`, `/api/v1/auth/refresh`, `/api/v1/admin/bootstrap`, and failed `POST /api/v1/admin/*` `403` events in `audit_logs`.

---

## 4. Cost Guardrails & Emergency Kill-Switch

> **CRITICAL REMINDER:** Cloudflare billing threshold emails are notifications ONLY — they do **not** automatically terminate egress or paid Workers usage. You must enforce hard caps via app guardrails and emergency kill-switches.

### Configurable Guardrails (`ops:guardrails:v1` in `CONFIG_KV`)
Managed via Admin Dashboard (`PUT /api/v1/admin/guardrails`):
- `maxActiveRooms` (default configured cap for simultaneous rooms)
- `maxViewersPerRoom` (default per-room admission ceiling)
- `maxStageCapacity` (enforces max `1 + 5 = 6` or lower)
- `budgetWarningGb` / `budgetHardCapGb` (operational tracking thresholds)
- `admissionDisabled` (`true` rejects all new room creations and non-privileged joins with `503 ADMISSION_PAUSED`)

### Emergency Kill-Switch (< 30 Seconds Response)
1. **Option A — Admin UI:** Log into Cloudflare Access protected Admin Console -> Guardrails -> Toggle **Emergency Admission Kill-Switch**.
2. **Option B — Direct CLI (if Admin UI unavailable):**
   ```powershell
   npx --workspace=@tiktok-live/api wrangler kv key put --binding=CONFIG_KV --env production "emergency:admission_disabled" "true"
   ```
3. To re-open admission after mitigation: set `"false"` (or toggle OFF in Admin UI).

---

## 5. Incident Response Runbook

| Severity | Trigger | Immediate Actions (< 15 min) | Recovery / Follow-up |
| :--- | :--- | :--- | :--- |
| **SEV-1 (Egress / Cost Spike)** | Sudden bandwidth spike, DDoS viewer flood, or unexpected SFU egress above `budgetWarningGb`. | 1. Enable Emergency Admission Kill-Switch (`emergency:admission_disabled = true`).<br>2. Lower `maxViewersPerRoom` & switch viewer policy to `host_only` via Admin.<br>3. Inspect active rooms and force-end abusive rooms via Admin. | Audit Cloudflare WAF rate-limiting rules; review `audit_logs` and IP patterns before re-enabling admission. |
| **SEV-1 (API / DO Outage)** | `/health` returning `503` or `>= 5%` `5xx` in `wrangler tail`. | 1. Check `wrangler tail --env production`.<br>2. If caused by recent deploy, run `wrangler rollback --env production`.<br>3. Check Cloudflare Status page for D1 / Realtime SFU incidents. | Capture root cause, add regression test in `apps/api/test/`, verify on staging. |
| **SEV-1 (Credential Compromise)** | Suspected leak of `JWT_SECRET`, `ROOM_TOKEN_SECRET`, `SFU_APP_SECRET`, `TURN_KEY_API_TOKEN`, or `ADMIN_BOOTSTRAP_SECRET`. | 1. Rotate compromised secrets immediately (`wrangler secret put ... --env production`).<br>2. Note: Rotating `JWT_SECRET` invalidates active JWTs immediately and forces clean re-login; also clear `user_sessions` in D1 if refresh tokens compromised.<br>3. Disable compromised admin user in Admin -> Users -> Suspend. | Audit git history & Cloudflare logs; confirm client bundles contain zero secrets. |
| **SEV-2 (Abusive Livestream / UGC)** | User report filed via `POST /api/v1/reports` or external escalation. | 1. Admin Dashboard -> Rooms / Reports -> Force End Room (`POST /api/v1/admin/rooms/:id/end`) and Suspend User (`PATCH /api/v1/admin/users/:id`).<br>2. Resolve report with audit reason. | Retain `audit_logs` and `moderation_actions` records for compliance review. |

---

## 6. Security & Store Compliance Checklists

### Pre-Production Security Checklist (Reference: [SECURITY_AUDIT.md](file:///e:/tiktok/docs/SECURITY_AUDIT.md))
- [ ] `NODE_ENV` / `ALLOW_DEV_AUTH` verified disabled (`ALLOW_DEV_AUTH !== "true"`) in `staging` & `production`.
- [ ] `REQUIRE_CF_ACCESS=true` configured on `production` Worker; Cloudflare Access policy protects Admin frontend + `/api/v1/admin/*`.
- [ ] One-time `POST /api/v1/admin/bootstrap` completed and `ADMIN_BOOTSTRAP_SECRET` deleted afterward (`wrangler secret delete ADMIN_BOOTSTRAP_SECRET --env production`) so bootstrap surface cannot even be probed.
- [ ] Static secret scan passes on `apps/mobile`, `apps/admin`, `apps/feasibility-web` and exported `dist/` bundles.
- [ ] `node scripts/verify-deploy-config.mjs --env production` exits `0`.

### Privacy Policy & App Store / Google Play UGC Compliance Checklist
- [ ] **Privacy Policy URL live (HTTPS):** Clearly discloses Camera (`NSCameraUsageDescription` / `CAMERA`), Microphone (`NSMicrophoneUsageDescription` / `RECORD_AUDIO`), Bluetooth audio (`BLUETOOTH_CONNECT`), WebRTC IP/media relay via Cloudflare SFU/TURN, account data (`email`, `username`, `displayName`), and data retention periods.
- [ ] **Account Deletion Flow:** Required by both Apple App Store (Guideline 5.1.1(v)) and Google Play Data Safety — verify soft-delete + session/token purge flow is accessible from in-app Settings + web instructions URL before Store submission.
- [ ] **User-Generated Content (UGC) Safety (Apple 1.2 & Google Play UGC):**
  - Mechanism to report abusive streams/chat/users (`POST /api/v1/reports` wired).
  - Mechanism to block abusive users (`user_blocks` table + moderation flow verified E2E on mobile).
  - 24-hour moderation response workflow via Admin Dashboard.
- [ ] **Google Play Data Safety & Apple Privacy Nutrition Labels:** Accurately declare User Info, User IDs, Photos/Videos/Audio (in-transit livestreaming, not recorded by default), Crash/Diagnostics.
