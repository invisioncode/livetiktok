# System Architecture

## 1. High-Level Topology

The platform cleanly separates **Control & Coordination** (Cloudflare Workers + SQLite Durable Objects + D1 + R2 + KV) from **Real-Time Media Transport** (Cloudflare Realtime SFU + Cloudflare STUN/TURN):

- **Clients (`apps/mobile`, `apps/feasibility-web`, `apps/admin`):** Never hold `SFU_APP_SECRET`, `TURN_KEY_API_TOKEN`, or signing keys. Clients authenticate to Workers using short-lived JWTs and room-scoped tokens, exchange WebSocket signaling/chat with `RoomDO`, and establish WebRTC DTLS/SRTP sessions directly with Cloudflare Realtime SFU.
- **Cloudflare Workers API (`apps/api`):** Validates inputs with Zod, checks JWT/room-token authorization, applies KV emergency circuit-breakers, dispatches room mutations to `RoomDO`, and calls the Realtime SFU HTTPS API (`https://rtc.live.cloudflare.com/v1`) through `MediaTransportProvider`.
- **Room Durable Objects (`RoomDO`, 1 SQLite DO per `room_id`):** Authoritative real-time coordinator for active room state, synchronous `1 host + N guests` stage seat locks, single-use invitation nonces, active publication locators, WebSocket Hibernation fan-out, and rate-limited live chat.
- **Cloudflare D1 / R2 / KV:**
  - **D1:** Normalized relational records (users, sessions, rooms, events, moderation, reports, audit logs). Never stores active WebRTC negotiation state.
  - **R2:** Avatars and room cover images. No default livestream recording in v1.
  - **KV:** Read-heavy discovery cache and emergency admission kill-switch flags (`emergency:admission_disabled`). Never source of truth for room membership or financial balances.

## 2. WebRTC Session Model

- **Separate `pubSessionId` and `subSessionId`:** Stage publishers (`HOST`, `CO_HOST`, `GUEST`) allocate a publishing PeerConnection (`pubSessionId`, `sendonly`) and a receiving PeerConnection (`subSessionId`, `recvonly`). Audience `VIEWER` users are permitted **only** `subSessionId`.
- **Backend-Controlled Track Authorization:** Subscribers do **not** pass arbitrary `publisherSessionId` or `trackName` values to the SFU. Workers query `RoomDO.getAuthorizedSubscriptions(userId)` which runs `resolveAuthorizedTracks()` according to the caller's role and the room's configured `audience_subscription_policy`.
- **Per-Session Serialized Negotiation:** Every `sessionId` executes SFU mutations sequentially through a FIFO queue (`SerializedSessionQueue`) fenced by a monotonic `attemptId`, ensuring an offer/answer exchange (including `PUT /renegotiate`) completes before the next mutation begins.

## 3. Logical Separation of Chat and Media

Chat transport runs over the authenticated `RoomDO` WebSocket control channel with its own per-user token-bucket rate limiter (`5` messages / `5s`) and moderation flags. Chat throttling, chat validation failures, or chat deletion never close or alter active SFU `pubSessionId`/`subSessionId` tracks.
