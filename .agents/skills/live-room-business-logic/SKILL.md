---
name: live-room-business-logic
description: >-
  Designs and implements backend room coordination, 1-host + 5-guest stage permissions,
  Durable Objects WebSocket signaling, and D1/R2/KV data boundaries on Cloudflare Workers.
  Use when building room lifecycle, stage promotion/demotion, moderation, or gift/coin
  ledgers. Don't use for SFU SDP/track mechanics (use livestream-sfu-engineering), mobile
  native code (use expo-native-media-engine), or load/security testing (use realtime-load-security-testing).
---

# Live Room Business Logic (Workers + DO + D1 + R2 + KV)

Governs the Cloudflare Workers backend, SQLite-backed Durable Objects (`RoomDO`), Cloudflare D1, Cloudflare R2, and Cloudflare KV boundaries for the TikTok-style livestream platform (**1 host + 5 simultaneous stage guests**, **audience viewers by default**).

## Activation Criteria

### Positive Triggers
- Implementing room creation, join/leave, end-live lifecycle, or heartbeat/reconciliation.
- Designing or modifying the **1 host + 5 guests** stage state machine (request to speak, host invite, promote, demote, kick, ban).
- Building Room Durable Object WebSocket Hibernation signaling, presence fan-out, and published SFU track locator discovery.
- Implementing authoritative D1 schemas, migrations, or double-entry coin/gift/payout transactions.
- Wiring R2 asset storage (covers, gift packs, moderation/VOD artifacts) or KV edge caching (live feed snapshots, static catalogs).

### Negative Triggers (Route Elsewhere)
- Realtime SFU HTTP calls (`sessions/new`, `tracks/new`, `/renegotiate`), simulcast, or TURN credentials -> use `livestream-sfu-engineering`.
- Mobile UI, Expo Router screens, or `react-native-webrtc` client code -> use `expo-native-media-engine` and Expo skills.
- Automated Vitest integration suites, chaos tests, security audits, or Workers CPU profiling -> use `realtime-load-security-testing`.
- Baseline DO SQLite / Workers / Wrangler CLI syntax -> consult `durable-objects`, `workers-best-practices`, and `cloudflare` references (`d1/`, `r2/`, `kv/`).

### Preconditions
- Never build backend, auth, SFU proxy, or financial routes in Expo Router `+api.ts` or EAS Hosting; all backend logic lives in Cloudflare Workers.
- Verify the project's D1 schema, Wrangler/Workers bindings (`ROOM_DO`, `DB`, `BUCKET`, `CACHE`), and `compatibility_date` before writing migrations or RPC methods.

## Architecture Boundaries & Hard Safeguards

### Authoritative Storage Boundary Matrix

| Service | Authoritative Ownership | Strictly Prohibited Uses |
| :--- | :--- | :--- |
| **Cloudflare D1** | **Sole source of truth** for financial transactions (coin balances, gift ledger, creator payouts), user accounts, room lifecycle records, permanent bans, and audit logs | Ephemeral per-frame presence or high-frequency WebSocket chat fan-out |
| **Durable Objects (SQLite, 1 DO per `roomId`)** | Ephemeral per-room coordination: active WebSocket connections, stage slots (1 host + <= 5 guests), pending invite/request leases, live SFU track locators (`pubSessionId`, `trackName`), monotonic `roomEpoch`/`stateVersion` | **Sole storage for financial transactions or authoritative business records (S8)**; single global DO across all rooms |
| **Cloudflare R2** | Binary media & static assets: room thumbnails, gift animations, moderation captures, optional VOD archives (Worker-authorized) | Authoritative transactional state or low-latency relational queries |
| **Cloudflare KV** | Read-heavy, eventually consistent edge cache: live room directory snapshots, gift catalog JSON, feature flags, public JWKS | Stage seat locks, immediate ban enforcement, session revocation, or financial balances |

Enforced project safeguards:
- **No custom SFU (S1) & no RealtimeKit (S2):** Workers/DOs coordinate room state and call `livestream-sfu-engineering` helpers; never implement a custom SFU or import RealtimeKit.
- **Backend owns rooms & roles (S3, S4):** Raw Realtime SFU provides no rooms, roles, or stage caps. Enforce all RBAC, ban checks, and 1+5 seat limits in Workers + `RoomDO`.
- **Separate publish vs. subscribe permissions (S6):** Default audience role is `VIEWER` (subscribe-only). Publish capability requires an active `HOST` or `STAGE_GUEST` seat in `RoomDO` SQLite.
- **No exposed secrets (S7):** Authenticate users via app JWT/session tokens; never pass `SFU_APP_SECRET` or raw internal DO/D1 credentials to clients.
- **D1 authoritative financial rule (S8):** Never store financial transactions, wallet balances, or authoritative business/moderation records *only* in Durable Objects. (This overrides generic DO inventory/booking examples in `durable-objects`.)
- **Viewer fan-out policy gate (S9):** `RoomDO` track discovery must filter track locators per the room's explicit viewer subscription policy rather than pushing unconditional all-6-video auto-subscribe instructions.

## Technical Procedures and Decision Trees

### 1. Storage & Caching Decision Tree

```text
What data is being persisted or read?
  ├── Financial ledger, wallet debit/credit, creator earnings, permanent ban, user/room record?
  │     └── MUST write atomically to Cloudflare D1 first (idempotent ledger). NEVER DO-only (S8).
  ├── Live room coordination (1+5 stage seats, active SFU track locators, WS presence, invite TTL)?
  │     └── Use SQLite-backed RoomDO (1 instance per roomId via getByName / idFromName).
  ├── Binary media object (thumbnail, gift bundle, recording, moderation snapshot)?
  │     └── Store in Cloudflare R2; authorize reads/writes via Worker; store object metadata key in D1.
  └── Public read-heavy config or directory feed tolerating eventual consistency (~60s+)?
        └── Use Workers Cache or Cloudflare KV (NEVER for seat locks, bans, or balances).
```

### 2. Role & Permission Matrix (Enforced Server-Side)

| Role | Default? | Max per Room | Subscribe Tracks | Publish Tracks (`pubSessionId`) | Stage & Room Admin |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `VIEWER` | **Yes** | Bounded by app policy | Allowed (per viewer fan-out policy) | **Denied (403)** | Denied |
| `STAGE_GUEST` | No | **5** (including `PROMOTING`) | Allowed (all stage tracks per policy) | **Allowed** (own tracks only) | Self-leave stage only |
| `HOST` | No | **1** | Allowed (all stage tracks) | **Allowed** (own tracks only) | Invite, promote, demote, kick, end room |
| `MODERATOR` | No | App-configured | Allowed (per viewer policy) | **Denied** (unless also seated guest) | Mute/kick/ban (per policy), cannot demote Host |

*Rule:* Validate user identity, room status (`LIVE`), ban status in D1/DO, and current seat role on **every** HTTP and WebSocket action. Never trust client-supplied `role`, `sessionId`, or `trackName`.

### 3. 1 Host + 5 Guests Stage State Machine & Concurrency Rules
Enforce `host_count == 1` and `guest_count (state IN ('PROMOTING', 'ON_STAGE')) <= 5` synchronously inside `RoomDO` SQLite:

```text
VIEWER --(request/invite)--> PENDING_LEASE (DO alarm TTL, e.g. 30s)
  |--(host approves + free guest slot < 5)--> PROMOTING (seat reserved, monotonic stateVersion++)
  |      |--(SFU pubSessionId + local tracks verified)--> ON_STAGE
  |      |--(timeout / media fail / host cancel)------> DEMOTING -> VIEWER
  |--(host/guest demote, kick, disconnect, or alarm expiry)--> DEMOTING
         └── Revoke publish right in SQLite -> Backend closes SFU local tracks -> Prune discovery -> Broadcast stateVersion++
```

**Critical Durable Object concurrency rules:**
1. **No `await` between SQLite check and write:** Perform the seat-count check and `PROMOTING` reservation in one synchronous `ctx.storage.sql.exec(...)` transaction block so two concurrent promotions cannot exceed 5 guests.
2. **Never hold `blockConcurrencyWhile()` across `fetch()`:** Reserve `PROMOTING` in SQLite, release any concurrency lock, execute external SFU or D1 calls, then commit `ON_STAGE` or roll back using a `seatEpoch` fence.
3. **WebSocket Hibernation:** Use `this.ctx.acceptWebSocket(ws)` and `ws.serializeAttachment({ userId, role, sessionEpoch })` so `RoomDO` survives hibernation without losing auth metadata.

### 4. Authoritative Financial / Gift Flow (D1-First Pattern — S8)
1. Client sends gift request with `roomId`, `giftId`, `recipientId`, and client-generated `idempotencyKey`.
2. Worker validates user auth, gift catalog price, and room `LIVE` status.
3. Worker executes an atomic `env.DB.batch([...])` in **D1**:
   - Check/insert `idempotencyKey` (unique constraint) + conditional `UPDATE wallets SET balance = balance - ? WHERE user_id = ? AND balance >= ?` + credit recipient + insert immutable `gift_transactions` ledger row. (Do not invent interactive SQL `BEGIN/COMMIT` sessions across separate Worker calls; D1 `batch()` executes statements atomically in order.)
4. **Only after D1 commits**, Worker calls `RoomDO` via RPC to broadcast the gift event over room WebSockets. If `RoomDO` RPC fails, D1 remains authoritative and logs/queues notification recovery without double-charging.

## Official Documentation References
- [Rules of Durable Objects](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/)
- [Durable Objects WebSocket Best Practices](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)
- [Durable Objects SQLite Storage API](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)
- [Cloudflare D1 Client API](https://developers.cloudflare.com/d1/build-with-d1/d1-client-api/) & [D1 Migrations](https://developers.cloudflare.com/d1/reference/migrations/)
- [Cloudflare R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/)
- [Cloudflare KV API](https://developers.cloudflare.com/kv/api/)
- [Workers Secrets Configuration](https://developers.cloudflare.com/workers/configuration/secrets/)
- [Workers Vitest Integration](https://developers.cloudflare.com/workers/testing/vitest-integration/)
- [Realtime SFU Architecture](https://developers.cloudflare.com/realtime/sfu/concepts/architecture/) & [Best Practices](https://developers.cloudflare.com/realtime/sfu/best-practices/)

## Failure Modes and Debugging Procedures

| Symptom / Failure | Root Cause | Diagnostic Steps | Recovery Procedure |
| :--- | :--- | :--- | :--- |
| >5 guests appear on stage under burst | `await` placed between SQLite count query and insert, or `KV` used for lock | Audit `RoomDO` SQLite transaction boundaries and concurrent promotion tests | Make count check + `PROMOTING` insert synchronous in DO SQLite; enforce `slot_index CHECK(slot_index BETWEEN 1 AND 5)` unique constraint. |
| Ghost guest stuck in `PROMOTING` | Mobile client crashed or lost network before publishing tracks | Inspect `RoomDO` stage table + `setAlarm()` cleanup timestamps | Use DO alarm TTL (e.g., 15–30s) to auto-demote unconfirmed `PROMOTING` seats and close SFU tracks. |
| Kicked/demoted user keeps publishing | Only UI disconnected or discovery removed without closing SFU tracks | Check `RoomDO` role revocation vs. SFU `tracks/close` logs | On demote/kick/ban: revoke DO role first, call SFU `tracks/close` on `pubSessionId`, remove discovery entry, close WS. |
| Duplicate gift charge or lost coins after DO eviction | Financial mutation placed in DO instead of D1, or missing `idempotencyKey` | Inspect D1 `gift_transactions` and DO error logs | Move all financial mutations strictly to D1 `db.batch()` with unique `idempotencyKey`; treat DO broadcast as best-effort post-commit. |
| `blockConcurrencyWhile` stalls room WebSockets | External `fetch()` to SFU or D1 executed inside `blockConcurrencyWhile()` | Profile DO request latency and audit `blockConcurrencyWhile` call sites | Restrict `blockConcurrencyWhile()` to constructor schema initialization only. |
| Stale ban bypass via cached KV | Ban checked only against KV instead of D1/RoomDO | Check ban propagation delay across PoPs | Enforce active room kicks/bans synchronously in `RoomDO` and authoritative checks in D1; never rely on KV for immediate revocation. |

## Acceptance Criteria
1. `RoomDO` SQLite enforces `1` host and `<= 5` stage guests atomically; 10-way concurrent promotion race tests result in exactly `5` successes and `5` clean rejections.
2. Audience members default to `VIEWER`; all publish endpoints reject `VIEWER` callers with `403` in automated tests.
3. All financial transactions and permanent room/moderation records are persisted in D1 with tested migration scripts and idempotent `db.batch()` semantics (zero DO-only financial state).
4. Kicking, demoting, or banning a stage guest atomically updates `RoomDO`, increments `stateVersion`, removes published track locators, and calls backend SFU cleanup.
5. Room discovery payload respects an explicit viewer fan-out policy gate (never unconditionally forcing all 6 video tracks onto every viewer).
6. All behavior is verified by reproducible `@cloudflare/vitest-pool-workers` integration tests before completion (S10).

## Explicit Prohibitions
- **NEVER invent D1, Durable Object, R2, KV, or Workers runtime APIs** (e.g., do not invent cross-request SQL transactions in D1 or undocumented DO methods). Verify against installed `@cloudflare/workers-types` and official docs.
- **NEVER store financial transactions, wallet balances, or authoritative business/audit records only in Durable Objects** (S8).
- **NEVER store backend APIs in Expo Router `+api.ts` or EAS Hosting**; use Cloudflare Workers.
- **NEVER use KV for stage locks, immediate bans, or financial state.**
- **NEVER allow `VIEWER` clients to publish tracks or perform stage mutations** (S4, S6).
- **NEVER expose `SFU_APP_SECRET` or privileged internal tokens to clients** (S7).
- **NEVER treat a feature as verified without reproducible Workers/DO/D1 tests** (S10).
