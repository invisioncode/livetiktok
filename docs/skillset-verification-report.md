# Livestream Platform — Agent Skills Library & Verification Report

**Workspace:** `e:\tiktok`  
**Skills Root:** `e:\tiktok\.agents\skills\`  
**Total Active Workspace Skills:** 25 (13 Expo + 8 Cloudflare + 4 Project-Specific)  
**Built-in Antigravity Skills Verified (No Collisions):** 17  
**Application Code Status:** None implemented (skillset preparation phase only).

---

## 1. Installed Skills and Their Sources

### 1.1 Official Expo Skills (`13` installed from `expo/skills`)
- **Repository:** `https://github.com/expo/skills`
- **Pinned Commit SHA:** `6ec5639dbb9c75b2e5ee89ff7f0b2c1c0bae9f1f`
- **Upstream Source Path:** `plugins/expo/skills/<skill-name>`

| Skill | Installed Path | Files | `SKILL.md` Lines | `SKILL.md` Bytes | Role in Platform |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `expo-overview` | `.agents/skills/expo-overview/` | 3 | 136 | 11,124 | Expo/EAS task router & SDK version detection rules |
| `expo-project-structure` | `.agents/skills/expo-project-structure/` | 2 | 110 | 7,062 | Folder layout conventions for Expo Router apps (client routes only; `+api.ts` excluded) |
| `expo-dev-client` | `.agents/skills/expo-dev-client/` | 2 | 183 | 6,574 | Expo Development Build setup, local/EAS builds, device launching |
| `expo-module` | `.agents/skills/expo-module/` | 8 | 146 | 6,839 | Custom Swift/Kotlin Expo Modules & config plugins for native media/audio |
| `expo-router` | `.agents/skills/expo-router/` | 8 | 235 | 7,443 | File-based navigation, stacks, modals, sheets, and feed routing |
| `expo-native-ui` | `.agents/skills/expo-native-ui/` | 9 | 197 | 13,416 | Native mobile styling, layout, media views, and responsive screens |
| `expo-animation` | `.agents/skills/expo-animation/` | 4 | 269 | 19,426 | Reanimated, Gesture Handler, swipe feed transitions, haptics |
| `expo-design-system` | `.agents/skills/expo-design-system/` | 4 | 371 | 19,425 | Design tokens, theme consistency, reusable component conventions |
| `expo-data-fetching` | `.agents/skills/expo-data-fetching/` | 4 | 473 | 14,253 | Authenticated REST client patterns, caching, retries |
| `expo-upgrade` | `.agents/skills/expo-upgrade/` | 12 | 148 | 8,917 | Safe Expo SDK upgrades and dependency conflict resolution |
| `eas-app-stores` | `.agents/skills/eas-app-stores/` | 9 | 201 | 13,631 | iOS/Android signing, TestFlight, App Store & Play Store delivery |
| `eas-workflows` | `.agents/skills/eas-workflows/` | 4 | 94 | 5,135 | CI/CD build/submit pipelines in `.eas/workflows/` |
| `eas-update` | `.agents/skills/eas-update/` | 2 | 143 | 10,871 | OTA JS/asset updates respecting native runtime version boundaries |

#### Excluded `expo/skills` (`12` excluded to avoid duplication, conflicts, or bloat)
- **From `plugins/expo/skills/` (`10`):**
  - `eas-hosting` — Targets EAS Hosting web/API deployment; conflicts with Cloudflare Workers backend.
  - `expo-web-to-native`, `expo-dom` — Web migration / WebView DOM wrappers unrelated to native livestreaming.
  - `expo-brownfield`, `expo-app-clip` — Brownfield embedding / iOS App Clips not in architecture scope.
  - `expo-examples` — Generic third-party SaaS integration examples (Stripe, Clerk, Supabase, etc.).
  - `eas-simulator` — Remote simulators lack physical camera/audio hardware for WebRTC validation, and its `SKILL.md` (`24,069` B upstream) exceeds the 24 KB preloaded body threshold.
  - `expo-ui` — Opinionated SDK 56+ SwiftUI/Compose component defaults that push Expo Go and conflict with custom dark livestream video overlays.
  - `eas-observe`, `eas-update-insights` — Optional paid EAS telemetry/rollout analytics add-ons not required by architecture constraints.
- **From `plugins/expo-experiments/skills/` (`2`):** `expo-mascot`, `expo-migrate-module` (experimental/unrelated).

---

### 1.2 Official Cloudflare Skills (`8` installed from `cloudflare/skills`)
- **Repository:** `https://github.com/cloudflare/skills`
- **Pinned Commit SHA:** `a1a43d22585ad23bc4e51dc45dd70be030315939`
- **Upstream Source Path:** `skills/<skill-name>`

| Skill | Installed Path | Files | `SKILL.md` Lines | `SKILL.md` Bytes | Role in Platform |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `cloudflare` | `.agents/skills/cloudflare/` | 130 | 177 | 33,551 | Product selection + `references/` for `d1/`, `r2/`, `kv/`, `bindings/`, `miniflare/`, `observability/`, `secrets-store/`, `waf/`, `queues/`, `tail-workers/` |
| `durable-objects` | `.agents/skills/durable-objects/` | 5 | 184 | 6,443 | SQLite-backed DO coordination, WebSockets, alarms, Vitest DO testing |
| `workers-best-practices` | `.agents/skills/workers-best-practices/` | 5 | 68 | 6,305 | Production Workers patterns, bindings, security, observability |
| `workers-development` | `.agents/skills/workers-development/` | 2 | 25 | 2,916 | Local dev, Local Explorer (`/cdn-cgi/local/explorer`), traces/logs |
| `workers-profiling` | `.agents/skills/workers-profiling/` | 2 | 48 | 2,252 | CPU and memory allocation profiling for Workers and Durable Objects |
| `wrangler` | `.agents/skills/wrangler/` | 2 | 75 | 11,888 | Wrangler CLI config, D1/DO/R2/KV resource management & deployment |
| `cf-cli` | `.agents/skills/cf-cli/` | 2 | 96 | 7,696 | Official `cf` CLI (beta) guidance cross-referenced by `cloudflare` & `wrangler` |
| `cloudflare-app-bootstrap` | `.agents/skills/cloudflare-app-bootstrap/` | 2 | 47 | 6,200 | Local binding wiring, D1/DO migrations, secret setup, verification |

#### Excluded `cloudflare/skills` (`17` excluded to avoid unrelated backend/AI/Zero Trust bloat)
- **AI / Sandbox:** `agents-sdk`, `sandbox-next`, `sandbox-stable`, `sandbox-migrate-to-next`.
- **Web Frameworks / Frontend:** `frameworks-on-cloudflare`, `nextjs-on-cloudflare`, `web-perf`, `turnstile-spin`.
- **Zero Trust / Networking / Email / Unrelated:** `cloudflare-one`, `cloudflare-one-migrations`, `gateway-workers`, `programmable-flow-protection`, `cloudflare-email-service`, `artifacts`, `basin`, `flagship`, `k2`.

---

## 2. Newly Created Project-Specific Skills

All four skills were authored cleanly in UTF-8 (no BOM), include valid YAML frontmatter with negative triggers, stay well under Antigravity's `500`-line / `24,000`-byte thresholds, and contain all seven required sections.

| Skill | Path | Lines | Bytes | Primary Responsibilities | Safeguards Enforced |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `livestream-sfu-engineering` | `.agents/skills/livestream-sfu-engineering/SKILL.md` | 161 | 15,962 | Cloudflare Realtime SFU HTTP API (`rtc.live.cloudflare.com/v1`), `pubSessionId` vs `subSessionId`, per-session SDP queue (`/renegotiate`), simulcast, TURN, error recovery, viewer fan-out policy | S1, S2, S3, S4, S5, S6, S7, S9, S10 |
| `live-room-business-logic` | `.agents/skills/live-room-business-logic/SKILL.md` | 141 | 13,861 | Workers + SQLite Room DO (1 host + 5 guests state machine), RBAC, WebSocket Hibernation, D1 authoritative financial ledger (`db.batch()`), R2/KV boundaries | S1, S2, S3, S4, S6, S7, S8, S9, S10 |
| `expo-native-media-engine` | `.agents/skills/expo-native-media-engine/SKILL.md` | 145 | 14,126 | Expo Dev Client + `react-native-webrtc`, config plugins, CNG prebuild, iOS `AVAudioSession` / Android `AudioManager`, client FIFO SDP queue, mobile hardware/decoder limits | S1, S2, S3, S4, S5, S6, S7, S9, S10 |
| `realtime-load-security-testing` | `.agents/skills/realtime-load-security-testing/SKILL.md` | 122 | 12,608 | Tier 1–4 verification matrix, negative RBAC & secret-leak tests, 1+5 race & SDP chaos tests, D1 durability under DO loss, load/profiling & evidence gates | S3, S4, S5, S6, S7, S8, S9, S10 |

**Phase 3 Technical Safeguards Coverage Matrix:**
- **S1** (No custom SFU): `livestream-sfu-engineering`, `live-room-business-logic`, `expo-native-media-engine`
- **S2** (Do not confuse Realtime SFU with RealtimeKit): `livestream-sfu-engineering`, `live-room-business-logic`, `expo-native-media-engine`
- **S3** (Raw SFU lacks room roles/stage management): `livestream-sfu-engineering`, `live-room-business-logic`, `expo-native-media-engine`, `realtime-load-security-testing`
- **S4** (Room auth & stage permissions in backend): `livestream-sfu-engineering`, `live-room-business-logic`, `expo-native-media-engine`, `realtime-load-security-testing`
- **S5** (Serialize WebRTC session negotiation): `livestream-sfu-engineering`, `expo-native-media-engine`, `realtime-load-security-testing`
- **S6** (Separate publish vs. subscribe permissions): `livestream-sfu-engineering`, `live-room-business-logic`, `expo-native-media-engine`, `realtime-load-security-testing`
- **S7** (Never expose SFU secrets/privileged creds to mobile): `livestream-sfu-engineering`, `live-room-business-logic`, `expo-native-media-engine`, `realtime-load-security-testing`
- **S8** (Never store financial/authoritative records only in DO): `live-room-business-logic`, `realtime-load-security-testing`
- **S9** (Do not send all stage video tracks to every viewer without explicit requirement): `livestream-sfu-engineering`, `live-room-business-logic`, `expo-native-media-engine`, `realtime-load-security-testing`
- **S10** (No feature claims without reproducible test): `livestream-sfu-engineering`, `live-room-business-logic`, `expo-native-media-engine`, `realtime-load-security-testing`

---

## 3. Discovery & Validation Verification Results

Verified by running `verify_skills.py` against `e:\tiktok\.agents\skills\` and Antigravity's built-in/global skill locations:
- **Discovery layout:** `25/25` skills sit exactly one level deep under `e:\tiktok\.agents\skills\<skill-name>\SKILL.md` with zero stray files and zero nested skill folders.
- **YAML & encoding:** `25/25` `SKILL.md` files pass UTF-8 (zero BOM) and YAML frontmatter validation (`name` matches folder name, `description` present and non-empty). All 4 custom skills have `description` lengths between `454` and `486` chars (well under `1,024` chars).
- **Deduplication:** `0` collisions across workspace (`25`), Antigravity built-in (`17` under `C:\Users\DELL\.gemini\antigravity\builtin\skills`), global config (`~/.gemini/config/skills/` — absent), and legacy global (`~/.gemini/antigravity/skills/` — absent).
- **Aggregate customization token budget:** `2,459` tokens (workspace) + `1,442` tokens (built-in) = **`3,902` tokens** out of Antigravity's `20,000`-token customization ceiling (`19.5%` utilization — zero risk of description eviction).
- **Custom skill link & section integrity:** All `4` custom skills contain all 7 mandatory sections, and all relative links in custom skills and installed official sub-references resolve cleanly.
- **Observed upstream warnings (non-blocking):**
  1. `cloudflare/SKILL.md` is `33,551` bytes (`177` lines), exceeding Antigravity's `24,000`-byte preloaded-body warning threshold (still under the `46,080`-byte per-read ceiling).
  2. `cloudflare/SKILL.md` contains 3 relative links to intentionally excluded sibling skills (`../nextjs-on-cloudflare/SKILL.md`, `../gateway-workers/SKILL.md`, `../programmable-flow-protection/SKILL.md`); these are optional rows in its product-discovery table and are not required by our architecture.
- **Antigravity runtime discovery:** Antigravity automatically discovers `<workspace>/.agents/skills/` before each turn. Note: `e:\tiktok` does not yet have a `.git` repository root; until `git init` is run, Antigravity inspects only the opened workspace folder (`e:\tiktok`) rather than walking parent directories.

---

## 4. Missing Technical References

1. **No upstream Cloudflare Realtime SFU or TURN skill/reference:** `cloudflare/skills` (`a1a43d22`) contains no `realtime`, `sfu`, `calls`, or `turn` skill or `references/` directory—only single-row links in `cloudflare/SKILL.md` (`skills/cloudflare/references/stream/` is for Cloudflare Stream, not Realtime SFU). *Mitigated by `livestream-sfu-engineering`, which embeds verified live docs from `developers.cloudflare.com/realtime/sfu/`.*
2. **No official Cloudflare Realtime SFU + React Native (`react-native-webrtc`) sample:** `github.com/cloudflare/realtime-examples` targets browser WebRTC, Node.js, and ESP32 firmware; there is no official Cloudflare reference implementation for `react-native-webrtc`. Mobile SDP/ICE/codec integration requires staged physical-device validation.
3. **Unverified mobile simulcast parity:** `react-native-webrtc` `addTransceiver(..., { sendEncodings })` behavior and `a=simulcast:send` generation vary across library versions and iOS/Android hardware encoders. Must be empirically verified once package versions are pinned.
4. **Unspecified Auth / Identity Provider & JWT/JWKS contract:** No auth provider (e.g., custom JWT, Apple/Google OAuth, Clerk, etc.) is specified yet for user authentication into Workers and `RoomDO` WebSockets.
5. **Unspecified Payment / IAP / Coin & Creator Payout provider:** No Apple App Store IAP / Google Play Billing receipt-verification or payout ledger schema is specified yet for the D1 financial pipeline.
6. **Unfinalized Viewer Video Fan-Out Product Policy:** Architecture constraints set `1 host + 5 guests` on stage and `audience members are viewers by default`, and prohibit streaming all stage video tracks to every viewer without an explicit product requirement. Before implementing viewer subscription logic, product/engineering must choose the explicit policy (e.g., host + active speaker video + all stage audio, selective tiles, or low-RID simulcast).
7. **Unpinned project dependency versions (greenfield workspace):** `package.json`, `app.json`, `wrangler.jsonc` (or `cloudflare.config.ts`), Expo SDK version, React Native version, and `react-native-webrtc` version do not exist yet in `e:\tiktok`.

---

## 5. Conflicting Instructions

| Conflict | Upstream Source & Exact Location | Project Resolution / Rule |
| :--- | :--- | :--- |
| **Expo Go vs. Expo Development Build** | `expo-native-ui/SKILL.md` L30–L36 (*"CRITICAL: Always try Expo Go first before creating custom builds"*); `expo-overview/SKILL.md` L115 | **Overridden:** `expo-native-media-engine` enforces Expo Development Builds (`expo-dev-client`) and physical devices because `react-native-webrtc` and native audio modules are absent from Expo Go. |
| **Expo Router `+api.ts` / EAS Hosting vs. Cloudflare Workers** | `expo-project-structure/SKILL.md` L22–L23 (`user+api.ts`, `settings+api.ts`); `expo-overview/SKILL.md` L42 (`eas-hosting`) | **Overridden:** `eas-hosting` was excluded; `live-room-business-logic` prohibits implementing backend/auth/SFU/ledger APIs in Expo `+api.ts` routes. All backend runs on Cloudflare Workers. |
| **`cf` CLI (beta) vs. Wrangler CLI** | `cloudflare/SKILL.md` L14–L17 & `wrangler/SKILL.md` L8 direct new projects to beta `cf` CLI and forbid creating `wrangler.*`; whereas `durable-objects/SKILL.md` L64, `workers-best-practices/SKILL.md` L45, and `cloudflare-app-bootstrap/SKILL.md` L22–L29 assume `wrangler.jsonc`, `wrangler types`, and `wrangler` | **Flagged for team decision:** Because `cf` is explicitly marked beta (`cf-cli/SKILL.md` L8) and `durable-objects` / `@cloudflare/vitest-pool-workers` workflows depend on `wrangler.jsonc` + `wrangler types`, confirm whether to standardize on `wrangler.jsonc` before project scaffolding. |
| **Workers Cache vs. Cloudflare KV** | `cloudflare/SKILL.md` L67, L147 prefers Workers Cache over KV unless a concrete requirement cannot be met | **Harmonized:** `live-room-business-logic` restricts KV strictly to read-heavy edge snapshots/catalogs when Workers Cache is insufficient, and bans KV for seat locks, immediate bans, or balances. |
| **Durable Objects for Transactional Records** | `durable-objects/SKILL.md` L48 lists *"Inventory, booking systems"* as DO use cases | **Overridden:** `live-room-business-logic` restricts Room DO SQLite to ephemeral live room/stage coordination and mandates **D1** as the sole authoritative store for financial transactions and permanent records (S8). |
| **Experimental `@expo/agent-cli@latest` & Home-Dir Mutation** | `expo-overview/SKILL.md` L73–L120 instructs routing `expo` commands through `@expo/agent-cli@latest` and suggesting `agents:setup` (which edits global user files) | **Guarded:** Verify `@expo/agent-cli` compatibility on Windows before relying on it; fall back to standard `npx expo` / `npx eas` if experimental CLI fails, and never run `agents:setup` without explicit user consent. |

---

## 6. Unsupported Assumptions

1. **Assuming Expo Go supports native WebRTC or audio-session modules** (`react-native-webrtc` requires native iOS/Android code via Expo Development Build).
2. **Assuming Cloudflare Realtime SFU provides rooms, roles, stage capacity, or presence**, or conflating **Realtime SFU** with **RealtimeKit**.
3. **Assuming browser WebRTC behavior applies identically to `react-native-webrtc`** (especially `sendEncodings` simulcast, codec availability, and background capture).
4. **Assuming iOS Simulator or Android Emulator runs prove mobile WebRTC readiness** (simulators lack real cameras, cellular NATs, hardware decoders, and thermal/audio-route behavior).
5. **Assuming Durable Objects SQLite alone is valid for coin wallets, gift purchases, or authoritative business/audit records** (violates S8).
6. **Assuming every audience viewer should automatically subscribe to all 6 stage video tracks (`1 host + 5 guests`)** without an explicit product requirement and egress/decoder budget sign-off (violates S9).
7. **Assuming mocked-SFU unit/Miniflare tests prove live WebRTC SDP, ICE, STUN/TURN, or media playback** (requires staging physical-device E2E + `RTCStatsReport`).
8. **Assuming beta `cf` CLI has stable parity with Wrangler** for `wrangler types`, D1 migrations, DO SQLite migrations, and `@cloudflare/vitest-pool-workers`.

---

## 7. Suggested Skill Activation Commands

Antigravity activates skills autonomously from task context or manually via `/<skill-name>` slash commands.

### Custom Project Skills (Primary Engineering Entry Points)
- **SFU sessions, tracks, SDP queues, TURN, simulcast:**  
  `/<skill>`: `/livestream-sfu-engineering`  
  *Prompt example:* `"Using /livestream-sfu-engineering, design the Worker SFU client with separate pubSessionId/subSessionId, per-session SDP serialization, and 406/410/partial-batch recovery."`
- **Workers + Room DO + D1 + R2 + KV state & RBAC:**  
  `/<skill>`: `/live-room-business-logic`  
  *Prompt example:* `"Using /live-room-business-logic, define the RoomDO SQLite schema for 1 host + 5 guests stage seats and the D1 idempotent gift ledger migration."`
- **Expo Dev Build + `react-native-webrtc` + iOS/Android audio:**  
  `/<skill>`: `/expo-native-media-engine`  
  *Prompt example:* `"Using /expo-native-media-engine and /expo-dev-client, configure react-native-webrtc, config plugins, AVAudioSession/AudioManager routing, and client pubPC/subPC queues."`
- **Security, concurrency, chaos, staging & load tests:**  
  `/<skill>`: `/realtime-load-security-testing`  
  *Prompt example:* `"Using /realtime-load-security-testing, build the Vitest Workers suite for 1+5 stage races, viewer publish 403 checks, SFU partial failures, and D1 gift idempotency."`

### Official Supporting Skills (Common Combinations)
- **Scaffold & configure Expo Dev Client + Navigation + UI:** `/expo-overview`, `/expo-project-structure`, `/expo-dev-client`, `/expo-router`, `/expo-native-ui`, `/expo-animation`, `/expo-design-system`, `/expo-module`
- **Cloudflare Workers, DO SQLite, D1/R2/KV, local dev & profiling:** `/cloudflare`, `/durable-objects`, `/workers-best-practices`, `/workers-development`, `/workers-profiling`, `/wrangler`, `/cloudflare-app-bootstrap`
- **Release & CI/CD:** `/eas-app-stores`, `/eas-workflows`, `/eas-update`

### Verify Discovery in Antigravity
- **Antigravity App:** Open **Settings -> Projects -> `tiktok` -> Customizations** (or **Customizations -> Installed**) to confirm all 25 workspace skills appear.
- **Antigravity CLI (`agy`):** Run `/skills` (and `/skills reload` if an existing CLI session was already open).
