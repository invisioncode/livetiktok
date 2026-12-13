# Deployment, Migrations & Rollback Runbook

**Last Updated:** 2026-12-13  
**Important:** Do not deploy to production or incur paid Cloudflare/Apple/Google plans without explicit authorization.

---

## 1. Prerequisites & Secrets Checklist

### Backend (`apps/api`)
Set these secrets via `wrangler secret put <NAME> --env <staging|production>` (NEVER place in `wrangler.jsonc` or client bundles):
- `SFU_APP_ID`: Cloudflare Realtime SFU App ID (from Cloudflare Dashboard -> Realtime -> SFU)
- `SFU_APP_SECRET`: Cloudflare Realtime SFU App Secret
- `TURN_KEY_ID`: Cloudflare TURN Key ID
- `TURN_KEY_API_TOKEN`: Cloudflare TURN API Token
- `JWT_SECRET`: High-entropy >= 32-byte random HMAC secret for access JWTs
- `ROOM_TOKEN_SECRET`: Separate >= 32-byte random HMAC secret for room tokens

For local development (`apps/api/.dev.vars`, gitignored): copy from [apps/api/.dev.vars.example](file:///e:/tiktok/apps/api/.dev.vars.example) and populate real staging SFU/TURN test keys.

### Provision Cloudflare Resources (Staging / Production)
Replace the zeroed placeholder IDs in [apps/api/wrangler.jsonc](file:///e:/tiktok/apps/api/wrangler.jsonc):
```powershell
npx wrangler login
npx wrangler d1 create tiktok-live-db-staging
npx wrangler kv namespace create CONFIG_KV_STAGING
npx wrangler r2 bucket create tiktok-live-media-staging
```
Update `database_id` and `kv_namespaces[].id` in `apps/api/wrangler.jsonc`.

---

## 2. Database Migration & Rollback Strategy (D1)

### Apply Migrations Safely
1. Always inspect SQL before running against staging/production: [0001_initial.sql](file:///e:/tiktok/apps/api/migrations/0001_initial.sql).
2. Back up D1 before applying schema updates:
   ```powershell
   npx wrangler d1 export tiktok-live-db-staging --remote --output=backup-pre-migration.sql --env staging
   ```
3. Apply migrations:
   ```powershell
   npx wrangler d1 migrations apply tiktok-live-db-staging --remote --env staging
   ```

### Rollback Procedure
- **Worker Code Rollback:** Use `npx wrangler rollback --env <staging|production>` to restore the previous deployed Worker script version immediately.
- **Schema Rollback:** D1 Time Travel (`npx wrangler d1 time-travel restore <db> --timestamp=<RFC3339>`) or re-import the pre-migration `.sql` backup exported above. Never run destructive `DROP TABLE` migrations on live tables without a staged backup.

---

## 3. Deploy Backend, Admin & Feasibility Harness

### Deploy Workers API + `RoomDO`
```powershell
npx --workspace=@tiktok-live/api wrangler deploy --env staging
```

### Build & Deploy Admin Dashboard (`apps/admin`)
```powershell
npm run build:admin
npx wrangler pages deploy apps/admin/dist --project-name=livetiktok-admin-staging
```
Protect the Admin hostname with **Cloudflare Access (Zero Trust)** on top of the built-in D1 `system_role === 'ADMIN'` + JWT enforcement.

### Emergency Admission Kill-Switch
If egress approaches budget thresholds:
- Via Admin Console: click **Activate Emergency Admission Kill-Switch** (`PUT /api/v1/admin/guardrails`).
- Via CLI:
  ```powershell
  npx wrangler kv key put --binding=CONFIG_KV --env staging "emergency:admission_disabled" "true"
  ```

---

## 4. Mobile Native Builds (`apps/mobile` — Android & iOS)

> **CRITICAL:** Expo Go is unsupported because `react-native-webrtc@155.0.2` requires custom native code. Always use **Expo Development Builds** (`expo-dev-client`) or release binaries built via EAS Build or local Android Studio / Xcode.

### Android (Development APK, Internal Release APK, Play Store AAB)
1. Validate CNG native project locally:
   ```powershell
   cd apps/mobile
   npx expo prebuild --platform android --clean --no-install
   ```
2. Using **EAS Build** (requires `EXPO_TOKEN` / `npx eas login` + `EXPO_PUBLIC_API_BASE_URL` configured for your deployed Worker):
   - **Development Client (APK):** `npx eas-cli build --platform android --profile development`
   - **Direct Testing Release APK:** `npx eas-cli build --platform android --profile preview`
   - **Play Store Production AAB:** `npx eas-cli build --platform android --profile production`
3. Alternatively, build locally on a machine with JDK 17 + Android Studio (`ANDROID_HOME` configured):
   ```powershell
   cd apps/mobile/android
   .\gradlew assembleRelease   # Outputs APK
   .\gradlew bundleRelease     # Outputs AAB
   ```

### iOS (Physical iPhone Dev Client & App Store IPA)
> **Host Constraint Note:** `npx expo prebuild --platform ios` skips generating `ios/` when run on Windows (`⚠️ Skipping generating the iOS native project files`). Generating/compiling `ios/` requires **macOS with Xcode + CocoaPods** OR **EAS Build cloud macOS runners**.

Required Apple credentials for physical-device installation / TestFlight:
- Paid **Apple Developer Program** account (`$99/year`).
- Provisioned **App ID** matching `com.livetiktok.app` + Ad Hoc / Development provisioning profile (for `development` / `preview` profiles with device UDIDs registered) or App Store distribution profile (`production`).

Run via EAS Build from any OS (once logged into Expo + Apple Developer):
```powershell
cd apps/mobile
npx eas-cli build --platform ios --profile development   # Internal physical iPhone Dev Build
npx eas-cli build --platform ios --profile production    # App Store / TestFlight IPA
```

---

## 5. Staging Real-Media Feasibility Probe
Once staging secrets (`SFU_APP_ID`, `SFU_APP_SECRET`, `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`) are configured and the API is running:
```powershell
node scripts/staging-media-proof.mjs
```
Then connect physical iOS + Android Dev Builds (`1 host + 5 guests + 20 viewers`) and record `RTCStatsReport` metrics before production sign-off.
