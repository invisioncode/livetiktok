# Test Execution Results (Verified Evidence)

**Execution Date:** 2026-12-13  
**Host Environment:** Windows (`NT 10.0.26300.0`), `node v24.14.1`, `npm 11.11.0`, `wrangler 4.173.1`  
**Methodology:** Strict separation between Automated Unit tests, Workers Runtime tests (Miniflare DO/D1/R2/KV + mocked `rtc.live.cloudflare.com`), Build/CNG validations, Config Preflight checks, and unexecuted Live Staging SFU / Physical Device tests.

---

## 1. Automated Verification Summary (Observed After Final Code & Doc Edits)

| Suite / Command | Scope & Environment | Result | Verified Details |
| :--- | :--- | :--- | :--- |
| `npm run typecheck` | All 6 workspaces (`media-protocol`, `shared-types`, `admin`, `api`, `feasibility-web`, `mobile`) | **PASSED (exit 0)** | Strict TypeScript `--noEmit` across all workspaces + `apps/api/test/tsconfig.json`. |
| `npm run test:unit` | Node / Vitest (`packages/media-protocol`) | **PASSED (10/10)** | 1 test file, 10 tests (`SerializedSessionQueue`, `resolveAuthorizedTracks`, `computeSubscriptionDelta`, `normalizeRtcStats`, plus `validatePublicApiBaseUrl`). |
| `npm run test:workers` | `@cloudflare/vitest-plugin` (Miniflare SQLite `RoomDO`, D1 `0001_initial.sql`, R2, KV, mocked SFU `fetch`) | **PASSED (19/19)** | 6 test files: room lifecycle & `1+5` concurrency, host recovery alarm, SFU contract/policies/partial failure, IDOR/nonce replay/chat isolation, SFU delta sync + `RENEGOTIATION_PENDING` lock + `6 publishers + 20 viewers + 2 concurrent rooms`, PBKDF2 auth/D1/R2/discovery/blocking, and Admin RBAC + `/health` probes + production `dev-token` block + one-time `ADMIN` bootstrap. |
| `npm run build:admin` | Vite 6 + TypeScript (`apps/admin`) | **PASSED (exit 0)** | Strict `tsc --noEmit && vite build` -> `39 modules transformed`, `dist/assets/*.js` (`297.37 kB`). |
| `npm run build:feasibility` | Vite 6 + TypeScript (`apps/feasibility-web`) | **PASSED (exit 0)** | Strict `tsc --noEmit && vite build` -> `45 modules transformed`, `dist/assets/*.js` (`302.21 kB`). |
| `npx --workspace=@tiktok-live/mobile expo export --platform web --output-dir dist` | Metro + Expo Router 58 (`apps/mobile`) | **PASSED (exit 0)** | `827 modules`, `13` web bundle chunks exported cleanly with `expo-secure-store` & `env.ts` validation. |
| `npx --workspace=@tiktok-live/mobile expo prebuild --platform android --clean --no-install` | Expo Continuous Native Generation (`apps/mobile`) | **PASSED (Android)** | Generated native `apps/mobile/android` cleanly with `expo-secure-store` and `@config-plugins/react-native-webrtc` (`CAMERA`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `BLUETOOTH_CONNECT`). *(iOS native generation requires macOS/Xcode runner via Codemagic.)* |
| `codemagic.yaml` YAML Validation | `js-yaml` parser | **PASSED (exit 0)** | Validated all 6 workflows: `android-development`, `android-preview`, `android-production`, `ios-development`, `ios-preview`, `ios-production`. |
| `node scripts/verify-deploy-config.mjs` | Deployment preflight validator | **PASSED (`--env development`) / DETECTS PLACEHOLDERS (`--env production`)** | Local `development` reports `0` errors (`2` expected `.dev.vars` placeholder SFU/TURN warnings); `staging` and `production` exit non-zero as expected until placeholder `00000000-...` IDs and `.example` domains in `wrangler.jsonc` are replaced. |
| Static Secret-Leak Scan | Client `src/` & `dist/` across `mobile`, `admin`, `feasibility-web` | **PASSED (0 leaks)** | `CLIENT_SECRET_LEAKS=0` for `SFU_APP_SECRET`, `TURN_KEY_API_TOKEN`, `ROOM_TOKEN_SECRET`, `JWT_SECRET`, `ADMIN_BOOTSTRAP_SECRET`, `CLOUDFLARE_API_TOKEN`. |

---

## 2. Unexecuted Tests (External Blockers — Honestly Reported as PENDING)

| Verification Tier | Blocker | Next Step |
| :--- | :--- | :--- |
| **Live Cloudflare Realtime SFU Staging Proof (`rtc.live.cloudflare.com`)** | `wrangler whoami` unauthenticated; `apps/api/wrangler.jsonc` uses placeholder IDs; `.dev.vars` holds placeholder SFU/TURN keys. | Supply real staging Cloudflare resources & secrets, then execute [REAL_MEDIA_ACCEPTANCE.md](file:///e:/tiktok/docs/REAL_MEDIA_ACCEPTANCE.md) (`RM-01`..`RM-11`). |
| **Android Signed APK / Play AAB Binary & Physical Device Test** | Windows host lacks `ANDROID_HOME`, `JAVA_HOME`, `adb`, and release keystore upload on Codemagic. | Run `android-preview` / `android-production` on Codemagic, install `.apk` on physical Android phones, capture `RTCStatsReport`. |
| **iOS Signed IPA & Physical iPhone Media Test** | Windows host cannot compile iOS/CocoaPods; paid Apple Developer account & App Store Connect API Key required on Codemagic. | Run `ios-preview` / `ios-production` on Codemagic `mac_mini_m2`, install `.ipa` on physical iPhones, capture `RTCStatsReport`. |
