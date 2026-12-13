# Known Issues & Defect Status Register

**Last Updated:** 2026-12-13  

---

## Resolved Engineering Defects (This Pass)

| ID | Component | Resolution Verified |
| :--- | :--- | :--- |
| **DEF-001** | `apps/api` + `apps/mobile` + `apps/feasibility-web` | **RESOLVED:** Added `RoomDO` `session_subscriptions` ledger + `computeSubscriptionDelta` + multi-pass client sync (`0` redundant SFU calls when unchanged; `tracks/close` on removals; `tracks/update` on RID changes; `mid`-to-`publisherUserId` tracking). Verified in `sfu-delta-and-scale.test.ts`. |
| **DEF-002** | `apps/api` + `RoomDO` | **RESOLVED:** Added `lock_epoch` + `pending_renegotiation` fencing (`409 RENEGOTIATION_PENDING` / `SESSION_BUSY`), `/media/publish/tracks/close`, `DELETE /media/sessions/:id`, and `410`/`406` session invalidation & client recovery. |
| **DEF-003** | `apps/mobile` (`NativeWebRtcEngine`) | **RESOLVED:** Added Android runtime `PermissionsAndroid` (`CAMERA`, `RECORD_AUDIO`, `BLUETOOTH_CONNECT`), local/host mute controls, native camera flip (`_switchCamera`), `AppState` pause/resume, ICE failure session rebuild, and WS auto-reconnect + heartbeat. |
| **DEF-004** | `apps/api` (`migrations/` + D1/R2/KV) | **RESOLVED:** Added 14-table D1 migration (`0001_initial.sql`), PBKDF2-SHA256 auth + rotating refresh sessions, R2 image upload/serve, KV discovery cache + invalidation, notifications, room blocks (`RoomDO` + D1), and role assignment. Verified in `auth-d1-and-discovery.test.ts`. |
| **DEF-005** | `apps/mobile` | **RESOLVED:** Completed all 8 primary Expo Router screens (`(auth)/login`, `(auth)/register`, `(tabs)/index` discovery, `(tabs)/create`, `(tabs)/notifications`, `(tabs)/profile`, `settings`, `room/[roomId]`) + verified Metro web export & Android CNG prebuild. |
| **DEF-006** | `apps/admin` + `admin.routes.ts` | **RESOLVED:** Created authenticated React + Vite Admin Console and protected `/api/v1/admin/*` endpoints with D1 `ADMIN` role checks and immutable `audit_logs`. Verified in `admin-and-security-hardening.test.ts` and `build:admin`. |
| **DEF-007** | `apps/api/src/http/utils.ts` | **RESOLVED:** Removed `"*"` CORS wildcard, added `256 KB` payload guard (`413`), KV auth rate limiting, and `maxActiveRooms`/`maxViewersPerRoom`/`admissionDisabled` operational guardrails. |

---

## Remaining Open Items / External Blockers

| ID | Severity | Component | Exact Remaining Gap | Required Action to Close |
| :--- | :--- | :--- | :--- | :--- |
| **EXT-001** | **CRITICAL** | Staging Cloudflare SFU & TURN | Local `apps/api/.dev.vars` contains placeholder `SFU_APP_ID`/`SFU_APP_SECRET`; live WebRTC media tests against `rtc.live.cloudflare.com` with 6 real camera publishers + 20 viewers have **not** yet executed. | Supply real SFU & TURN keys via `.dev.vars` / `wrangler secret put` and run `node scripts/staging-media-proof.mjs` + live multi-device room test. |
| **EXT-002** | **HIGH** | Android APK/AAB & iOS IPA | Host Windows environment lacks `ANDROID_HOME`, `JAVA_HOME`, `adb`, macOS/Xcode, and `EXPO_TOKEN`. CNG generated & validated `apps/mobile/android` (`AndroidManifest.xml`, `build.gradle`), whereas `npx expo prebuild --platform ios` explicitly skips `ios/` generation on Windows. | Run `npx eas-cli build --platform android --profile preview` (APK) & `production` (AAB), and run `eas build --platform ios` with paid Apple Developer provisioning profile, then test on physical iPhone & Android devices. |
| **EXT-003** | **LOW** | `apps/mobile/app.config.ts` | CNG prebuild noted: `userInterfaceStyle: "dark"` recommends installing `expo-system-ui` if edge-to-edge system bars are customized natively. | Non-blocking; add `expo-system-ui` if light/dark Android nav-bar override is needed in production. |
