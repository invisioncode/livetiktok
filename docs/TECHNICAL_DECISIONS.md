# Technical Decisions (ADRs)

## ADR-001: Cloudflare Realtime SFU vs. RealtimeKit / Custom SFU
- **Decision:** Use **Cloudflare Realtime SFU** (`https://rtc.live.cloudflare.com/v1`) behind a provider interface (`MediaTransportProvider` -> `CloudflareRealtimeSfuProvider`).
- **Rationale:** Realtime SFU provides programmable low-level WebRTC track forwarding without imposing RealtimeKit's meeting abstractions, while avoiding the cost and operational burden of building or self-hosting a custom SFU.

## ADR-002: Standardize on Wrangler (`wrangler.jsonc`) Over Beta `cf` CLI
- **Decision:** Use local **Wrangler (`^4.x`)** and `wrangler.jsonc`.
- **Rationale:** `durable-objects` SQLite migrations, `wrangler types`, D1 migrations, and `@cloudflare/vitest-plugin` rely directly on `wrangler.jsonc`, whereas `cf` is still marked beta.

## ADR-003: Package Manager — npm Workspaces
- **Decision:** Use **npm workspaces** (`npm 11.11.0` bundled with Node `v24.14.1`).
- **Rationale:** Zero extra global tooling required on Windows while supporting strict workspace linking across `packages/*` and `apps/*`.

## ADR-004: Default Audience Subscription Policy
- **Decision:** Configurable per-room `audience_subscription_policy` defaulting to `HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO`, with `ALL_STAGE_VIDEO` and `AUDIO_ONLY` selectable without rewriting the media engine.
- **Rationale:** Reduces viewer SFU egress by `~68%` (`~0.47 GB/viewer-hr` vs `~1.485 GB/viewer-hr` for 6 simultaneous 550 kbps video streams) and prevents hardware video decoder exhaustion on mid-tier Android devices.

## ADR-005: Host Disconnect Recovery Window (`45s`)
- **Decision:** When the host disconnects unexpectedly, `RoomDO` transitions `room_status` to `HOST_RECONNECTING` and schedules a Durable Object alarm (`45s` default via `HOST_RECONNECT_GRACE_SECONDS`). If the host reconnects and republishes within the window, the room returns to `LIVE`; otherwise the alarm ends the room and cleans up SFU tracks.
- **Rationale:** Prevents transient mobile cellular handoffs from killing an active 6-publisher room while guaranteeing bounded cleanup of stale rooms.

## ADR-006: Expo Development Build Mandate
- **Decision:** Require **Expo Development Builds** (`expo-dev-client` + `@config-plugins/react-native-webrtc`) for all mobile WebRTC work; Expo Go is explicitly unsupported.
- **Rationale:** `react-native-webrtc` and native iOS `AVAudioSession` / Android `AudioManager` integrations require custom native binaries absent from Expo Go.

## ADR-007: Admin Authentication
- **Decision:** Implement Workers RBAC (`role = 'ADMIN'`) with dedicated short-lived admin JWTs and immutable `audit_logs`, designed to support optional Cloudflare Access Zero Trust headers in front of the Admin origin.
