# System Architecture

**Last Updated:** 2026-12-13

## 1. High-Level Topology

The platform separates **Control & Coordination** (Cloudflare Workers + SQLite Durable Objects + D1 + R2 + KV) from **Real-Time Media Transport** (Cloudflare Realtime SFU + Cloudflare STUN/TURN):

- **Clients (`apps/mobile`, `apps/feasibility-web`, `apps/admin`):** Never hold `SFU_APP_SECRET`, `TURN_KEY_API_TOKEN`, or signing keys. Clients authenticate via D1-backed PBKDF2 login/refresh tokens, short-lived `accessToken` JWTs (`15m`), and room-scoped `roomToken` JWTs (`5m`), exchange WebSocket signaling/chat with `RoomDO`, and establish WebRTC DTLS/SRTP sessions directly with Cloudflare Realtime SFU.
- **Cloudflare Workers API (`apps/api`):**
  - `src/routes/auth.routes.ts`: Register/login/refresh/logout/me, profile updates, R2 image upload/retrieval (`<= 5 MB`, MIME-validated), notifications, abuse reports, and dev-only token helper (`ENVIRONMENT=development|test`).
  - `src/routes/rooms.routes.ts`: KV-cached D1 live room discovery feed (`GET /api/v1/rooms`), room lifecycle, stage invitations/requests/removals/mutes/roles/blocks, chat & moderation, and SFU signaling/delta subscription sync.
  - `src/routes/admin.routes.ts`: D1-verified `ADMIN` RBAC console endpoints (overview/egress estimate, live `RoomDO` inspection, force-end room, user suspend/ban/activate, reports triage, immutable `audit_logs`, and KV operational guardrails).
- **Room Durable Objects (`RoomDO`, 1 SQLite DO per `room_id`):** Authoritative real-time coordinator for active room state (`room_status`, `participants`, atomic `1 host + <= 5 guests` `stage_members` seat locks, `session_ownership` lock epochs & `pending_renegotiation` fences, `session_subscriptions` delta tracking, single-use hashed invitation nonces, blocked users, WebSocket Hibernation fan-out, and isolated rate-limited live chat).
- **Cloudflare D1 / R2 / KV:**
  - **D1 (`0001_initial.sql`, 14 normalized tables):** `users`, `user_sessions`, `user_profiles`, `live_rooms`, `live_room_participants`, `live_room_events`, `guest_invitations`, `guest_join_requests`, `chat_messages`, `moderation_actions`, `user_blocks`, `notifications`, `reports`, `audit_logs`. Active WebRTC SDP/ICE/negotiation state is never stored in D1.
  - **R2 (`MEDIA_BUCKET`):** Avatars and room cover objects (no default livestream recording in v1).
  - **KV (`CONFIG_KV`):** Live discovery directory edge cache (`discovery:live:v1`), auth IP rate-limit windows, and operational guardrails (`emergency:admission_disabled`, `ops:guardrails:v1`). Never authoritative for stage seats or bans.

## 2. WebRTC Session & Delta Synchronization Model

- **Separate `pubSessionId` and `subSessionId`:** Stage publishers (`HOST`, `CO_HOST`, `GUEST`) allocate a publishing PeerConnection (`pubSessionId`, `sendonly`) and a receiving PeerConnection (`subSessionId`, `recvonly`). Audience `VIEWER` users may only allocate `subSessionId`.
- **Delta Subscriptions (`computeSubscriptionDelta`):** `RoomDO.planSubscriptionSync` compares `resolveAuthorizedTracks` output against `session_subscriptions`. Unchanged state returns `sfu: null` with zero SFU HTTP requests; removed tracks invoke `PUT /tracks/close`; new tracks invoke `POST /tracks/new`; simulcast quality changes invoke `PUT /tracks/update`. Each response returns `subscribedTracks` (`mid -> publisherUserId, trackName`) so clients map tiles accurately.
- **Per-Session Serialization & Recovery:** Client-side `SerializedSessionQueue` + `attemptId` fencing pairs with `RoomDO` `lock_epoch` + `pending_renegotiation` fencing. Upstream `410`/`406`/`425` triggers `invalidateMediaSession` cleanly so clients rebuild a fresh SFU session.
