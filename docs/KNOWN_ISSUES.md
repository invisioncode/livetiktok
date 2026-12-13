# Known Issues & Defect Status Register

**Last Updated:** 2026-12-13  

---

## Resolved Engineering Defects

| ID | Component | Resolution Verified |
| :--- | :--- | :--- |
| **DEF-001** | `apps/api` + `apps/mobile` + `apps/feasibility-web` | **RESOLVED:** Added `RoomDO` `session_subscriptions` ledger + `computeSubscriptionDelta` + multi-pass client sync (`0` redundant SFU calls when unchanged; `tracks/close` on removals; `tracks/update` on RID changes; `mid`-to-`publisherUserId` tracking). Verified in `sfu-delta-and-scale.test.ts`. |
| **DEF-002** | `apps/api` + `RoomDO` | **RESOLVED:** Added `lock_epoch` + `pending_renegotiation` fencing (`409 RENEGOTIATION_PENDING` / `SESSION_BUSY`), `/media/publish/tracks/close`, `DELETE /media/sessions/:id`, and `410`/`406` session invalidation & client recovery. |
| **DEF-003** | `apps/mobile` (`NativeWebRtcEngine`) | **RESOLVED:** Added Android runtime `PermissionsAndroid` (`CAMERA`, `RECORD_AUDIO`, `BLUETOOTH_CONNECT`), local/host mute controls, native camera flip (`_switchCamera`), `AppState` pause/resume, ICE failure session rebuild, and WS auto-reconnect + heartbeat. |
| **DEF-004** | `apps/api` (`migrations/` + D1/R2/KV) | **RESOLVED:** Added 14-table D1 migration (`0001_initial.sql`), PBKDF2-SHA256 auth + rotating refresh sessions, R2 image upload/serve, KV discovery cache + invalidation, notifications, room blocks (`RoomDO` + D1), and role assignment. Verified in `auth-d1-and-discovery.test.ts`. |
| **DEF-005** | `apps/mobile` | **RESOLVED:** Completed all 8 primary Expo Router screens + `expo-secure-store` native persistence + refresh token rotation + strict `EXPO_PUBLIC_API_BASE_URL` validation + gating dev login out of staging/production builds. |
| **DEF-006** | `apps/admin` + `apps/feasibility-web` + `admin.routes.ts` | **RESOLVED:** Added `VITE_API_BASE_URL` / `VITE_APP_ENV` URL validation, gated dev token helpers out of production/staging UI, wired Admin Guardrails UI controls, added `REQUIRE_CF_ACCESS` perimeter enforcement + one-time `POST /api/v1/admin/bootstrap`, and KV rate limit on `/auth/refresh`. |
| **DEF-007** | `apps/api/src/http/utils.ts` & `src/index.ts` | **RESOLVED:** Removed `"*"` CORS wildcard, added `256 KB` payload guard (`413`), upgraded `/health` with non-sensitive boolean checks (`d1`, `kv`, `r2`, `sfuConfigured`, `turnConfigured`, `secretsConfigured`), and added [verify-deploy-config.mjs](file:///e:/tiktok/scripts/verify-deploy-config.mjs). |

---

## Remaining Open Items / External Blockers

| ID | Severity | Component | Exact Remaining Gap | Required Action to Close |
| :--- | :--- | :--- | :--- | :--- |
| **EXT-001** | **CRITICAL** | Staging & Production Cloudflare Provisioning | `wrangler whoami` unauthenticated; [apps/api/wrangler.jsonc](file:///e:/tiktok/apps/api/wrangler.jsonc) contains `00000000-...` placeholder D1/KV IDs and `.example` domains; `.dev.vars` holds placeholder SFU/TURN IDs. | Authenticate `wrangler login`, provision D1/KV/R2 + Realtime SFU App + TURN key, update `wrangler.jsonc`, set secrets (`wrangler secret put`), pass `verify-deploy-config.mjs --env staging`, deploy Worker & Pages, bootstrap first Admin. |
| **EXT-002** | **HIGH** | Android APK/AAB & iOS IPA Signing/Build | Host Windows environment lacks `ANDROID_HOME`, `JAVA_HOME`, `adb`, macOS/Xcode, keystore credentials, and Apple Developer / App Store Connect API Key. Local CNG generated `apps/mobile/android`; `ios/` requires macOS runner. | Connect `invisioncode/livetiktok` in Codemagic with Android keystore (`livetiktok_android_keystore`) and Apple App Store Connect API Key (`livetiktok_app_store_connect`), set `EXPO_PUBLIC_API_BASE_URL`, and execute `codemagic.yaml` workflows. |
| **EXT-003** | **CRITICAL** | Live SFU & Physical Device Acceptance | Real `1 host + 5 guests + 20 viewers` across `2+` rooms on physical Android & iOS with forced TURN relay and Wi-Fi->4G/5G handoff has **not** been executed against live `rtc.live.cloudflare.com`. | Execute [REAL_MEDIA_ACCEPTANCE.md](file:///e:/tiktok/docs/REAL_MEDIA_ACCEPTANCE.md) after closing `EXT-001` & `EXT-002`. |
| **EXT-004** | **LOW** | `apps/mobile/app.config.ts` | Expo Prebuild emits informational notice: `android: userInterfaceStyle: Install expo-system-ui in your project to enable this feature.` | Optional/non-blocking unless native system navigation bar theming customization is desired. |
