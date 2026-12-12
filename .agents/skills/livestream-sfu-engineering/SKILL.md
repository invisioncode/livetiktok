---
name: livestream-sfu-engineering
description: >-
  Engineers Cloudflare Realtime SFU media transport on Cloudflare Workers for the
  livestream platform (1 host + 5 guests on stage, viewers by default). Use when
  implementing SFU sessions, track publish/subscribe flows, SDP negotiation queues,
  simulcast, TURN credentials, or SFU error recovery. Don't use for room RBAC/D1
  ledgers (use live-room-business-logic), mobile WebRTC/Expo native setup (use
  expo-native-media-engine), or load/security testing (use realtime-load-security-testing).
---

# Livestream SFU Engineering (Cloudflare Realtime SFU)

Engineers the media transport integration between Cloudflare Workers and **Cloudflare Realtime SFU** (`https://rtc.live.cloudflare.com/v1`) for a TikTok-style livestream platform targeting **1 host + 5 simultaneous stage guests** and **viewer-by-default audience members**.

## Activation Criteria

### Positive Triggers
- Creating, inspecting, updating, or closing Realtime SFU sessions (`sessions/new`), media tracks (`tracks/new`, `tracks/update`, `tracks/close`), or SFU DataChannels.
- Designing or implementing per-session SDP offer/answer/renegotiation serialization (`PUT /renegotiate`).
- Configuring STUN/TURN ICE server provisioning via Cloudflare TURN (`stun.cloudflare.com:3478`, `turn.cloudflare.com`).
- Implementing simulcast layer selection (`preferredRid`, `priorityOrdering`, `ridNotAvailable`) or viewer media fan-out policies.
- Diagnosing Realtime SFU HTTP errors (`406`, `410`, `425`, `503`), partial batch failures, or track inactivity timeouts.

### Negative Triggers (Route Elsewhere)
- Room state, 1+5 stage slot locking, RBAC authorization, Durable Objects SQLite, D1 financial ledgers, R2, or KV -> use `live-room-business-logic`.
- Mobile `react-native-webrtc`, Expo Development Build config plugins, `AVAudioSession`, Android `AudioManager`, or hardware decoding -> use `expo-native-media-engine`.
- Load testing, chaos injection, negative security tests, or Workers profiling -> use `realtime-load-security-testing`.
- Generic Workers best practices or DO configuration -> consult `workers-best-practices` and `durable-objects`.

### Preconditions
- `SFU_APP_ID` and `SFU_APP_SECRET` (and TURN credentials if used) are stored exclusively as backend Worker secrets (`wrangler secret` / environment bindings) and never exposed to clients.
- An upstream authorization decision from the Worker/Room DO has already verified the caller's identity, room membership, and publish vs. subscribe permission before any SFU API call runs.

## Architecture Boundaries & Hard Safeguards

| Layer | Owns | Explicitly Does NOT Own |
| :--- | :--- | :--- |
| **Cloudflare Realtime SFU** | Anycast WebRTC ICE/DTLS termination, media track & DataChannel forwarding, simulcast RID selection | Rooms, participant roles, stage capacity, presence discovery, authorization, billing |
| **Application Backend (Workers + Room DO)** | AuthN/AuthZ, `SFU_APP_SECRET`, room & stage state, track locator registry, per-session SDP serialization queue | Custom media packet routing, transcoding, or raw RTP forwarding |
| **Mobile Client (Expo Dev Build)** | Local capture (`pubPC`), remote playback (`subPC`), SDP creation/application, short-lived user/room & TURN credentials | `SFU_APP_SECRET`, arbitrary SFU proxy calls, self-asserted stage permissions |

Enforced project safeguards:
- **No custom SFU (S1):** Never build a custom WebRTC SFU, media router, or media relay in Workers, Containers, or Node.js.
- **SFU vs. RealtimeKit distinction (S2):** Never mix Cloudflare **RealtimeKit** SDKs, presets, or meeting APIs into this **Realtime SFU** architecture.
- **No built-in room/stage semantics (S3):** Raw Realtime SFU has no concept of rooms, hosts, guests, or viewers. `appId`, `sessionId`, and `trackName` are resource locators, never permissions.
- **Backend authorization (S4) & publish/subscribe separation (S6):** Separate publishing sessions (`pubSessionId`) from receiving sessions (`subSessionId`). Only `HOST` and authorized `STAGE_GUEST` users may allocate `pubSessionId` or publish `location: "local"` tracks; `VIEWER` users receive only `subSessionId` and `location: "remote"` subscriptions.
- **Credential boundary (S7):** Never expose `SFU_APP_SECRET` or unrestricted SFU proxy endpoints to mobile clients.
- **Viewer fan-out protection (S9):** Never auto-subscribe every audience viewer to all 6 stage video tracks (`1 host + 5 guests`) without an explicit written product requirement and egress/decoder budget sign-off.

## Technical Procedures and Decision Trees

### 1. Verified Realtime SFU Connection HTTP API Contract
Base URL: `https://rtc.live.cloudflare.com/v1`  
Headers: `Authorization: Bearer <SFU_APP_SECRET>` and `Content-Type: application/json`

| Operation | Method & Path | Critical Rules |
| :--- | :--- | :--- |
| Create session | `POST /apps/{appId}/sessions/new` | **Omit JSON body entirely** (empty request body). Optional `?correlationId=...` query param is diagnostic-only and NOT idempotent. |
| Publish or subscribe tracks | `POST /apps/{appId}/sessions/{sessionId}/tracks/new` | Keep every item in `tracks` either `location: "local"` OR `location: "remote"`. Max **64 tracks** per request. |
| Update tracks | `PUT /apps/{appId}/sessions/{sessionId}/tracks/update` | Updates existing subscriptions (e.g., simulcast `preferredRid` by receiving `mid`). |
| Complete SFU offer | `PUT /apps/{appId}/sessions/{sessionId}/renegotiate` | Submit client SDP answer when a prior response returned `requiresImmediateRenegotiation: true`. |
| Close tracks | `PUT /apps/{appId}/sessions/{sessionId}/tracks/close` | Close specific tracks on a live session; inspect per-item close status. |
| Inspect session | `GET /apps/{appId}/sessions/{sessionId}` | Inspect live `tracks` and `dataChannels` while connected. Discard `sessionId` after PeerConnection closes (no final snapshot after close). |
| DataChannels | `POST .../datachannels/establish`, `new`, `PUT .../update`, `close` | Shares the same PeerConnection negotiation queue as media tracks. Use `server-events` for initial `establish`. |

### 2. Platform Limits, Codecs & ICE Constraints (Verified)
- **Rate limit:** **50 requests/second per session** (scoped per `sessionId`, not per app).
- **Batch size:** Up to **64 tracks** per `tracks/new` call; WebSocket adapters accept 1–4 track entries.
- **Inactivity & reuse windows:**
  - Media track receives **no incoming packets for 30s** -> track is garbage-collected; republish and rebuild subscriptions.
  - Session loses WebRTC connectivity -> **30s session/track reuse window**; replace failed/closed connections immediately or create a new session after the window.
  - `waitForAck: true` remote DataChannel -> closes if first subscriber message does not arrive within **30s**.
- **Supported codecs:** Video: `H.264`, `H.265`, `VP8`, `VP9`, `AV1`. Audio: `Opus`, `G.711 A-law`, `G.711 µ-law`.
- **STUN / TURN:** STUN `stun.cloudflare.com:3478` (free). TURN `turn.cloudflare.com` (UDP/TCP/TLS; short-lived credentials generated server-side). TURN egress into Cloudflare Realtime SFU is not double-billed; SFU/TURN share a **1,000 GB/month** free egress allowance, then `$0.05/GB`.

### 3. Per-Session Negotiation Serialization Decision Tree (S5)
Each SFU `sessionId` maps 1:1 to a single `RTCPeerConnection` and a single SDP offer/answer state machine. Overlapping operations cause HTTP `406` or `invalid_session_description`.

```text
Incoming SFU mutation for sessionId (tracks/new | tracks/update | tracks/close)
  ├── Is there an active in-flight mutation or pending /renegotiate on this sessionId?
  │     ├── YES -> Enqueue in per-session FIFO queue; do NOT emit HTTP call or SDP yet.
  │     └── NO  -> Acquire per-session lock (tag with monotonic attemptId).
  ├── Check authorization in backend/Room DO for caller + target tracks.
  │     └── Denied -> Release lock, return 403 (zero SFU API calls).
  ├── Send SFU HTTPS API request.
  │     ├── Inspect HTTP status AND every item in tracks[] / dataChannels[].
  │     │     └── Retain successful allocations even on partial batch failure.
  │     └── Does response have requiresImmediateRenegotiation === true?
  │           ├── YES -> Deliver SFU SDP offer to client -> await client SDP answer
  │           │          -> call PUT /renegotiate -> await 200 OK before releasing lock!
  │           └── NO  -> Deliver SFU SDP answer (if endpoint-initiated) -> await client apply ack
  │                      -> release lock and dequeue next item.
```

*Rule:* Use separate `pubSessionId` and `subSessionId` per stage participant so incoming guest subscriptions never block or collide with local track publication.

### 4. Viewer Video Fan-Out Decision Tree (S9)
Subscribing 10,000 viewers to 6 full-bitrate video tracks (`1 host + 5 guests`) multiplies SFU egress by `6x` and saturates mobile hardware decoders. Choose the explicit product policy before wiring viewer auto-subscriptions:

```text
Target user role in room?
  ├── HOST or STAGE_GUEST (max 6 users)
  │     └── Subscribe to active stage audio + stage video tracks (respecting device decode budget).
  └── VIEWER (default audience)
        ├── Is there an explicit written product requirement + cost/decoder sign-off for all 6 videos?
        │     ├── NO (DEFAULT) -> Use one of:
        │     │     1) Host video + active-speaker video + all stage audio tracks, OR
        │     │     2) Host video + selective/carousel guest video + stage audio, OR
        │     │     3) Low-bitrate simulcast RID (if mobile publisher simulcast is verified on device).
        │     └── YES -> Require explicit per-viewer bitrate cap, RID policy, and egress budget gate.
```

When using simulcast on subscriptions, set `simulcast: { preferredRid, priorityOrdering: "asciibetical", ridNotAvailable: "asciibetical" }` (note both fallback fields default to `"none"` if omitted).

## Official Documentation References
- [Realtime SFU Overview](https://developers.cloudflare.com/realtime/sfu/) ([llms.txt](https://developers.cloudflare.com/realtime/sfu/llms.txt))
- [Application Architecture](https://developers.cloudflare.com/realtime/sfu/concepts/architecture/)
- [Sessions and Tracks](https://developers.cloudflare.com/realtime/sfu/concepts/sessions-tracks/)
- [Negotiation and Session Lifecycle](https://developers.cloudflare.com/realtime/sfu/concepts/negotiation/)
- [Connection Patterns](https://developers.cloudflare.com/realtime/sfu/get-started/connection-patterns/)
- [Connection HTTP API](https://developers.cloudflare.com/realtime/sfu/api/) ([OpenAPI YAML](https://developers.cloudflare.com/realtime/static/realtime-api-2024-05-21.yaml))
- [Simulcast](https://developers.cloudflare.com/realtime/sfu/features/simulcast/)
- [SFU Best Practices](https://developers.cloudflare.com/realtime/sfu/best-practices/)
- [Observability](https://developers.cloudflare.com/realtime/sfu/observability/) & [Error Codes](https://developers.cloudflare.com/realtime/sfu/observability/error-codes/)
- [Limits, Timeouts, and Quotas](https://developers.cloudflare.com/realtime/sfu/platform/limits/) & [Pricing](https://developers.cloudflare.com/realtime/sfu/platform/pricing/)
- [Cloudflare TURN](https://developers.cloudflare.com/realtime/turn/) & [Generate TURN Credentials](https://developers.cloudflare.com/realtime/turn/generate-credentials/)
- [RealtimeKit (Contrast Only — Do Not Use)](https://developers.cloudflare.com/realtime/realtimekit/)
- [Official Realtime Examples](https://github.com/cloudflare/realtime-examples)

## Failure Modes and Debugging Procedures

| Symptom / Error | Root Cause | Diagnostic Steps | Recovery Procedure |
| :--- | :--- | :--- | :--- |
| HTTP `406` on `tracks/new` or `/renegotiate` | Concurrent mutation before prior SDP exchange finished, or invalid SDP state | Check per-session lock logs, `signalingState`, and SFU `errorCode` / `errorDescription` | Enforce FIFO per-session queue; if SDP state is desynced, replace session with new `attemptId`. |
| `invalid_session_description` | Stale offer/answer order, mismatched `mid`, or unsupported codec | Compare client `RTCPeerConnection` transceivers/`mid`s against SFU request | Serialize SDP; verify mobile codecs (`H.264`/`VP8`/`Opus`); recreate session if unrecoverable. |
| HTTP `410` / `425` `session_error` | Session expired/closed or PeerConnection not yet connected | Check client ICE state (`connected` required) and 30s disconnect reuse window | If still connecting, finish initial SDP; if closed/410, discard `sessionId` and create replacement session. |
| HTTP `200` with item `errorCode` | Partial batch failure (e.g., publisher track inactive or invalid `trackName`) | Inspect every element in `tracks[]` before updating room discovery | Retain successful items; remove dead publisher tracks from discovery; retry failed items individually. |
| Lost response on `/renegotiate` or `tracks/new` | Worker/network timeout mid-negotiation | Call `GET /sessions/{sessionId}` only if PeerConnection is still live; note inspection cannot recover lost SDP | Follow Cloudflare recovery table: if SDP was lost, discard session and rebuild with a fresh `attemptId`. |
| Video freezes after 30s mute/background | SFU 30s media inactivity track garbage-collection | Verify outbound RTP packets / `bytesSent`; check SFU track status | Republish track on `pubSessionId`, update Room DO locators, and trigger subscriber re-subscription. |
| `unauthorized` / `not_found` | Wrong `SFU_APP_SECRET` or `SFU_APP_ID` | Verify Worker secret binding vs. target environment (dev vs. staging vs. prod) | Rotate/bind matching SFU App ID & Secret; never fall back to client credentials. |

## Acceptance Criteria
1. All SFU API calls execute strictly on Cloudflare Workers using Worker secret bindings; static and runtime scans show zero `SFU_APP_SECRET` exposure in mobile bundles or responses.
2. Publishing (`pubSessionId`) and subscribing (`subSessionId`) endpoints enforce separate backend authorization checks; unauthorized publish or cross-room track requests return `403` without calling `rtc.live.cloudflare.com`.
3. Per-session mutation queue passes automated concurrency tests simulating simultaneous stage joins, track updates, and `/renegotiate` round trips with zero unhandled `406` race errors.
4. Partial batch failures, `410`/`425` `session_error`, and 30s inactivity expirations are handled via deterministic recovery tests using `attemptId` fencing.
5. Viewer subscription logic enforces an explicit fan-out policy (never unconditionally pulling 6 stage video tracks per viewer without documented sign-off).
6. End-to-end staging verification runs against a real Cloudflare Realtime SFU staging app with physical devices and captured telemetry before declaring any media feature complete (S10).

## Explicit Prohibitions
- **NEVER invent Realtime SFU API endpoints, query parameters, or response fields** (e.g., do not invent `/rooms`, `/roles`, `/kick`, or pass JSON payloads to `POST /sessions/new`). Verify every field against the official Connection API OpenAPI schema.
- **NEVER implement a custom SFU** or media relay server (S1).
- **NEVER confuse Realtime SFU with RealtimeKit** or import RealtimeKit meeting SDKs/APIs (S2).
- **NEVER assume Realtime SFU manages rooms, roles, or stage permissions** (S3, S4).
- **NEVER allow unserialized concurrent mutations on the same `sessionId`** (S5).
- **NEVER collapse publish and subscribe permissions into one unvalidated endpoint** (S6).
- **NEVER expose `SFU_APP_SECRET` or privileged Cloudflare tokens to mobile clients** (S7).
- **NEVER stream all 6 stage video tracks to every viewer without an explicit product requirement** (S9).
- **NEVER claim SFU integration works without a reproducible test** (S10).
