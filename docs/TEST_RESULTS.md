# Test Execution Results (Verified Evidence)

**Execution Date:** 2026-12-13  
**Host Environment:** Windows (`NT 10.0.26300.0`), `node v24.14.1`, `npm 11.11.0`, `wrangler 4.173.1`  
**Methodology:** Strict separation between Automated Unit tests, Workers Runtime tests (Miniflare DO/D1/R2/KV + mocked `rtc.live.cloudflare.com`), Build/CNG validations, and unexecuted Live Staging SFU / Physical Device tests.

---

## 1. Automated Verification Summary (Observed After Final Code Edits)

| Suite / Command | Scope & Environment | Result | Details |
| :--- | :--- | :--- | :--- |
| `npm run typecheck` | All 6 workspaces (`media-protocol`, `shared-types`, `admin`, `api`, `feasibility-web`, `mobile`) | **PASSED (exit 0)** | Strict TypeScript `--noEmit` (plus `apps/api/test/tsconfig.json`). |
| `npm run test:unit` | Node / Vitest (`packages/media-protocol`) | **PASSED (9/9)** | 1 test file, 9 assertions (`SerializedSessionQueue`, `resolveAuthorizedTracks`, `computeSubscriptionDelta`, `normalizeRtcStats`) in `1.19s`. |
| `npm run test:workers` | `@cloudflare/vitest-plugin` (Miniflare SQLite `RoomDO`, D1 `0001_initial.sql`, R2, KV, mocked SFU `fetch`) | **PASSED (18/18)** | 6 test files in `16.48s`: room lifecycle & `1+5` concurrency race, host recovery alarm, SFU contract/policies/partial failure, IDOR/nonce replay/chat isolation, SFU delta sync + `RENEGOTIATION_PENDING` lock + `6 publishers + 20 viewers + 2 concurrent rooms`, PBKDF2 auth/D1/R2/discovery/blocking, and Admin RBAC/moderation/guardrails/audit logs. |
| `npm run build:feasibility` | Vite 6 + TypeScript (`apps/feasibility-web`) | **PASSED (exit 0)** | `34 modules transformed`, `241.71 kB` JS bundle (`612ms`). |
| `npm run build:admin` | Vite 6 + TypeScript (`apps/admin`) | **PASSED (exit 0)** | `28 modules transformed`, `235.76 kB` JS bundle (`497ms`). |
| `npx expo export --platform web` | Metro + Expo Router 58 (`apps/mobile`) | **PASSED (exit 0)** | `813 modules`, exported 13 web route chunks (`(auth)/login`, `(auth)/register`, `(tabs)/index`, `(tabs)/create`, `(tabs)/notifications`, `(tabs)/profile`, `settings`, `room/[roomId]`). |
| `npx expo prebuild --clean --no-install` | Expo Continuous Native Generation (`apps/mobile`) | **Android PASSED / iOS SKIPPED (Windows)** | Generated `apps/mobile/android` cleanly (`AndroidManifest.xml` verified with `CAMERA`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `BLUETOOTH_CONNECT`, `livetiktok://` intent filter; `build.gradle` namespace `com.livetiktok.app`). Windows CLI skipped `ios/` generation with explicit notice to run on macOS/Linux or EAS. |
| Static Secret-Leak Scan | All client source & `dist/` artifacts | **PASSED (0 leaks)** | `CLIENT_SECRET_LEAKS=0` for `SFU_APP_SECRET`, `TURN_KEY_API_TOKEN`, `ROOM_TOKEN_SECRET`, `JWT_SECRET`, `CLOUDFLARE_API_TOKEN`. |

---

## 2. Unexecuted Tests (External Blockers — Honestly Reported as PENDING)

| Verification Tier | Blocker | Required Action |
| :--- | :--- | :--- |
| **Live Cloudflare Realtime SFU Staging Proof (`rtc.live.cloudflare.com`)** | `apps/api/.dev.vars` holds placeholder `SFU_APP_ID`/`SFU_APP_SECRET` (`CLOUDFLARE_API_TOKEN` unset; `wrangler whoami` unauthenticated). | Provide staging SFU/TURN keys and run `node scripts/staging-media-proof.mjs` + 6 real cameras & mics + 20 viewers. |
| **Android APK / AAB & Physical Android Device Media Test** | Windows host lacks `ANDROID_HOME`, `JAVA_HOME`, `adb`, and `EXPO_TOKEN`. | Run `npx eas-cli build --platform android --profile preview` (APK) & `production` (AAB), install on physical Android, capture `RTCStatsReport`. |
| **iOS Native Project / IPA & Physical iPhone Media Test** | Windows host cannot run Xcode/CocoaPods; `EXPO_TOKEN` & Apple Developer credentials unset. | Run `npx eas-cli build --platform ios --profile development` on EAS / macOS Xcode with valid Apple Developer provisioning profile, install on physical iPhone, capture `RTCStatsReport`. |
