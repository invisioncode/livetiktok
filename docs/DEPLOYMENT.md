# Deployment, Migrations & Rollback Runbook

**Last Updated:** 2026-12-13  
**Important:** Do not deploy to production or incur paid Cloudflare, Apple, or Google plans without explicit user authorization. Never commit real credentials or secrets to Git.

Related operational runbooks:
- [CODEMAGIC_SETUP.md](file:///e:/tiktok/docs/CODEMAGIC_SETUP.md) — Android APK/AAB & iOS IPA CI/CD builds
- [REAL_MEDIA_ACCEPTANCE.md](file:///e:/tiktok/docs/REAL_MEDIA_ACCEPTANCE.md) — Phase 7 live SFU/TURN & physical-device protocol
- [OPERATIONS_RUNBOOK.md](file:///e:/tiktok/docs/OPERATIONS_RUNBOOK.md) — Phase 8 D1 backups, observability, guardrails, kill-switch & compliance

---

## 1. Prerequisites & Cloudflare Resource Provisioning

Authenticate Wrangler first:
```powershell
npx wrangler login
npx wrangler whoami
```

### Staging Resources (`--env staging`)
```powershell
npx wrangler d1 create tiktok-live-db-staging
npx wrangler kv namespace create CONFIG_KV_STAGING
npx wrangler r2 bucket create tiktok-live-media-staging
```

### Production Resources (`--env production`)
```powershell
npx wrangler d1 create tiktok-live-db-production
npx wrangler kv namespace create CONFIG_KV_PRODUCTION
npx wrangler r2 bucket create tiktok-live-media-production
```

Update the real `database_id` and `kv_namespaces[].id` values plus real `ALLOWED_ORIGINS` / `R2_PUBLIC_URL` in [apps/api/wrangler.jsonc](file:///e:/tiktok/apps/api/wrangler.jsonc) (keeping staging and production IDs strictly separate).

### Worker Secrets Checklist (`apps/api`)
Set secrets independently for `--env staging` and `--env production` via `wrangler secret put` (NEVER in `wrangler.jsonc` or mobile/web `VITE_*`/`EXPO_PUBLIC_*` variables):
- `SFU_APP_ID`: Cloudflare Realtime SFU App ID (Dashboard -> Realtime -> SFU)
- `SFU_APP_SECRET`: Cloudflare Realtime SFU App Secret
- `TURN_KEY_ID`: Cloudflare TURN Key ID
- `TURN_KEY_API_TOKEN`: Cloudflare TURN API Token
- `JWT_SECRET`: High-entropy `>= 32`-byte HMAC secret for access JWTs
- `ROOM_TOKEN_SECRET`: Separate high-entropy `>= 32`-byte HMAC secret for room tokens
- `ADMIN_BOOTSTRAP_SECRET`: High-entropy temporary secret used ONLY once to bootstrap the first `ADMIN` user (recommended to delete immediately after bootstrap succeeds)
- `REQUIRE_CF_ACCESS` *(recommended `"true"` in production vars/secrets)*: Forces Cloudflare Access header (`Cf-Access-Authenticated-User-Email` or `Cf-Access-Jwt-Assertion`) on `/api/v1/admin/*` and `/api/v1/admin/bootstrap`.

For local development (`apps/api/.dev.vars`, gitignored): copy [apps/api/.dev.vars.example](file:///e:/tiktok/apps/api/.dev.vars.example).

### Run Automated Preflight Config Validator
Before any deploy, run:
```powershell
node scripts/verify-deploy-config.mjs --env staging
node scripts/verify-deploy-config.mjs --env production
```
The script exits non-zero if placeholder IDs (`00000000-...`), `.example` domains, `localhost` origins, wildcard CORS, or staging-in-production collisions remain.

---

## 2. Database Migration & Rollback Strategy (D1)

1. Review SQL before applying: [0001_initial.sql](file:///e:/tiktok/apps/api/migrations/0001_initial.sql).
2. Back up D1 before every migration on live environments (example for `staging`; use `tiktok-live-db-production` and `--env production` for production):
   ```powershell
   npx --workspace=@tiktok-live/api wrangler d1 export tiktok-live-db-staging --remote --output="backup-staging-pre-migration.sql" --env staging
   ```
3. Apply migrations:
   ```powershell
   npx --workspace=@tiktok-live/api wrangler d1 migrations apply tiktok-live-db-staging --remote --env staging
   npx --workspace=@tiktok-live/api wrangler d1 migrations apply tiktok-live-db-production --remote --env production
   ```
4. **Rollback:** See [OPERATIONS_RUNBOOK.md](file:///e:/tiktok/docs/OPERATIONS_RUNBOOK.md) (`wrangler rollback` for Worker scripts + `wrangler d1 time-travel restore` / `.sql` backup for D1).

---

## 3. Deploy Workers Backend, Bootstrap First Admin & Verify Health

### Deploy `apps/api` Worker + `RoomDO`
```powershell
# Staging
node scripts/verify-deploy-config.mjs --env staging
npx --workspace=@tiktok-live/api wrangler deploy --env staging

# Production (ONLY after staging Phase 7 sign-off & explicit approval)
node scripts/verify-deploy-config.mjs --env production
npx --workspace=@tiktok-live/api wrangler deploy --env production
```

### Verify `/health`
```powershell
Invoke-RestMethod "https://<WORKER_HOST>/health"
```
Verify `ok === true` and `checks`: `d1`, `kv`, `r2`, `sfuConfigured`, `turnConfigured`, `secretsConfigured` are all `true`.

### Bootstrap the Initial `ADMIN` Account (Zero Privilege Escalation)
Regular registration (`POST /api/v1/auth/register`) always creates `USER` and `ALLOW_DEV_AUTH` is rejected in `staging`/`production`. Bootstrap the very first admin once (succeeds ONLY when `COUNT(ADMIN) === 0`):
```powershell
$body = @{
  username = "opsadmin"
  email = "ops@your-domain.com"
  password = "<STRONG_12+_CHAR_PASSWORD>"
  displayName = "Operations Admin"
} | ConvertTo-Json

Invoke-RestMethod -Method POST -Uri "https://<WORKER_HOST>/api/v1/admin/bootstrap" `
  -Headers @{ "X-Admin-Bootstrap-Secret" = "<ADMIN_BOOTSTRAP_SECRET>"; "Content-Type" = "application/json" } `
  -Body $body
```
Then remove the one-time bootstrap secret:
```powershell
npx --workspace=@tiktok-live/api wrangler secret delete ADMIN_BOOTSTRAP_SECRET --env staging
```

---

## 4. Deploy Admin Dashboard & Feasibility Harness to Cloudflare Pages

### Admin Dashboard (`apps/admin`)
```powershell
$env:VITE_APP_ENV = "staging"   # or "production"
$env:VITE_API_BASE_URL = "https://<WORKER_HOST>"
npm run build:admin
npx wrangler pages deploy apps/admin/dist --project-name=livetiktok-admin-staging
```
In Cloudflare Dashboard -> **Zero Trust -> Access -> Applications**, attach an Access policy covering both the Admin Pages hostname and `https://<API_HOST>/api/v1/admin/*`.

### WebRTC Feasibility Probe (`apps/feasibility-web`)
```powershell
$env:VITE_APP_ENV = "staging"   # or "production"
$env:VITE_API_BASE_URL = "https://<WORKER_HOST>"
npm run build:feasibility
npx wrangler pages deploy apps/feasibility-web/dist --project-name=livetiktok-feasibility-staging
```
> Keep staging/production `ALLOWED_ORIGINS` in [apps/api/wrangler.jsonc](file:///e:/tiktok/apps/api/wrangler.jsonc) synchronized with both Cloudflare Pages custom domains.

---

## 5. Mobile Releases via Codemagic (Android & iOS)

> **CRITICAL:** Expo Go is unsupported because `react-native-webrtc@155.0.2` requires native WebRTC bindings. Use **Codemagic CI/CD** ([codemagic.yaml](file:///e:/tiktok/codemagic.yaml)) or a full local Android/Xcode toolchain.

1. Set `EXPO_PUBLIC_API_BASE_URL` in Codemagic group `livetiktok_mobile_env` (e.g., staging Worker URL for `android-preview`/`ios-preview`, production API domain for `android-production`/`ios-production`). Workflows automatically set `EXPO_PUBLIC_APP_ENV`.
2. Follow [CODEMAGIC_SETUP.md](file:///e:/tiktok/docs/CODEMAGIC_SETUP.md) for Android release keystore (`livetiktok_android_keystore`) and App Store Connect API Key (`livetiktok_app_store_connect`).
3. Do **not** enable `publishing:` in `codemagic.yaml` until staging acceptance tests ([REAL_MEDIA_ACCEPTANCE.md](file:///e:/tiktok/docs/REAL_MEDIA_ACCEPTANCE.md)) are complete.
