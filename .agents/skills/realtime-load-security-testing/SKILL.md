---
name: realtime-load-security-testing
description: >-
  Defines reproducible testing, security verification, concurrency/chaos checks, and load
  profiling for the Cloudflare Workers, Durable Objects, D1, Realtime SFU, and Expo Dev Build
  livestream platform. Use when writing Vitest runtime tests, RBAC/secret-leak audits, race
  tests, or staging/load gates. Don't use for SFU API design (use livestream-sfu-engineering),
  room logic design (use live-room-business-logic), or mobile setup (use expo-native-media-engine).
---

# Realtime Load & Security Testing

Enforces reproducible verification, authorization/credential security testing, concurrency/chaos testing, and load profiling across Cloudflare Workers, Durable Objects, D1, Realtime SFU, and Expo Development Builds.

## Activation Criteria

### Positive Triggers
- Writing or running unit tests, `@cloudflare/vitest-pool-workers` integration tests, or D1/DO/R2/KV runtime tests.
- Building negative security tests for RBAC (`VIEWER` vs. `STAGE_GUEST` vs. `HOST`), publish/subscribe separation, kick/ban revocation, rate limits, or secret-leak scanning.
- Testing race conditions (1+5 stage capacity under concurrent joins, SDP negotiation serialization, SFU partial-batch failures, DO eviction vs. D1 gift idempotency).
- Designing or running staging media verification (physical devices + `RTCStatsReport`), stepped load/soak tests, or `workers-profiling` CPU/memory diagnostics.
- Reviewing a pull request or feature claim to verify reproducible test evidence exists (S10).

### Negative Triggers (Route Elsewhere)
- Implementing Realtime SFU session/track flows -> use `livestream-sfu-engineering`.
- Implementing Room DO state machines or D1 schemas -> use `live-room-business-logic`.
- Implementing Expo Dev Client native media or audio routing -> use `expo-native-media-engine`.
- Low-level Wrangler / Vitest config boilerplate -> consult `durable-objects` (`references/testing.md`) and `workers-profiling`.

### Preconditions
- **Isolated Environments Only:** Never run load, chaos, or destructive tests against production SFU `appId`s, production D1 databases, or production R2 buckets. Use Miniflare/Vitest for Tier 1–2 and dedicated staging bindings/SFU App IDs for Tier 3–4.
- Identify exact test runner, pinned `wrangler` / `@cloudflare/vitest-pool-workers` versions, and target environment before writing or executing suites.

## Architecture Boundaries & Hard Safeguards

| Verification Tier | Runtime & Mocks | What It Proves | What It CANNOT Prove |
| :--- | :--- | :--- | :--- |
| **Tier 1: Unit** | Node/Vitest pure TS | Queue ordering, state transitions, RBAC guards, payload validation | DO SQLite atomicity, D1 SQL constraints, real WebRTC |
| **Tier 2: Workers Runtime** | `@cloudflare/vitest-pool-workers` (real Miniflare DO SQLite, D1, R2, KV; mocked SFU HTTP) | DO concurrency, D1 `db.batch()` idempotency, auth boundaries, SFU fault-handling logic | Live ICE/STUN/TURN, real SDP codecs, SFU 50 req/s edge behavior |
| **Tier 3: Staging E2E** | Deployed staging Worker + staging SFU App ID + physical iOS & Android Dev Builds | Real SDP negotiation, `RTCStatsReport` media flow, audio routing, hardware decode | High-audience fan-out scale, DO/Worker CPU saturation |
| **Tier 4: Load & Profiling** | Staging Worker + synthetic WS/HTTP load + stepped SFU viewers + `workers-profiling` | Room DO WS fan-out latency, D1 contention, SFU egress projections, CPU/memory hotspots | Unverified mobile thermal behavior unless paired with physical-device soak |

Enforced project safeguards:
- **Test backend auth & separation (S3, S4, S6):** Every negative test suite must prove `VIEWER` cannot publish tracks, impersonate roles, or hijack another session's `mid`/`trackName`.
- **Test SDP serialization (S5):** Concurrency tests must prove overlapping mutations on one `sessionId` never issue parallel SFU HTTP calls before `/renegotiate` completes.
- **Verify zero secret leakage (S7):** Automated scans and API/log assertions must prove `SFU_APP_SECRET` and Cloudflare tokens never appear in mobile code, `EXPO_PUBLIC_*`, API payloads, or client logs.
- **Verify D1 durability under DO loss (S8):** Chaos tests must simulate DO reset/eviction during gift transactions and confirm D1 holds the exact-once authoritative ledger.
- **Verify viewer fan-out policy (S9):** Automated tests must assert viewers only subscribe per explicit room policy and compute projected SFU egress (`$0.05/GB` above `1,000 GB` free tier).
- **No evidence, no pass (S10):** Never claim any feature, bugfix, or scalability target works without citing the exact reproducible command, environment, and observed pass output.

## Technical Procedures and Decision Trees

### 1. Verification Selection Decision Tree

```text
What changed or needs sign-off?
  ├── Pure helper (queue, validator, permission check) -> Run Tier 1 Unit + Tier 2 Runtime tests.
  ├── Room DO, D1 migration, R2/KV, or auth middleware -> MUST run Tier 2 (`@cloudflare/vitest-pool-workers`)
  │     including negative RBAC tests, 1+5 race test, and D1 idempotency test.
  ├── SFU negotiation logic or error recovery -> Tier 2 mocked SFU fault-injection + Tier 3 live staging SFU smoke.
  ├── Mobile native media, audio, or Dev Build config -> MUST run Tier 3 on physical iOS & Android Dev Builds
  │     with captured `RTCStatsReport` (never simulator-only).
  └── Fan-out scaling, WebSocket broadcast, or CPU/memory optimization -> Tier 4 stepped load + `workers-profiling`.
```

### 2. Mandatory Security & Authorization Test Matrix

| Test Case | Setup / Attack Vector | Expected Reproducible Outcome |
| :--- | :--- | :--- |
| **T-SEC-01: Secret boundary** | Scan mobile bundle, `app.json`, `EXPO_PUBLIC_*`, HTTP responses, and structured logs | Zero occurrences of `SFU_APP_SECRET`, Cloudflare API tokens, or TURN master secrets (S7). |
| **T-SEC-02: Viewer publish block** | Authenticated `VIEWER` calls `POST /publish` or sends WS stage-publish message | HTTP `403` / WS error; **0** outbound calls to `rtc.live.cloudflare.com` (S4, S6). |
| **T-SEC-03: No unrestricted SFU proxy** | Client passes arbitrary `sessionId` or foreign `trackName` to backend subscribe/close endpoint | Backend ignores/rejects client-chosen SFU targets outside authorized `RoomDO` registry (S3, S4). |
| **T-SEC-04: Kick/ban revocation** | Host kicks/bans active `STAGE_GUEST`; guest retries publish, `/renegotiate`, and old JWT | Immediate `RoomDO` revocation, SFU `tracks/close` called, track removed from discovery, replay returns `403`. |
| **T-SEC-05: Abuse & rate limits** | Burst room joins, hand-raises, gift requests, and SFU mutations | Worker rate-limiter throttles (`429`); per-session SFU queue stays strictly under **50 req/s per session**. |

### 3. Mandatory Concurrency, Chaos & Durability Test Matrix

1. **1 Host + 5 Guests Stage Race (`T-CON-01`):** Dispatch `10` concurrent guest promotion requests to `RoomDO` with `1` host and `0` guests. Assert **exactly 5** transition to `PROMOTING`/`ON_STAGE`, **5** fail deterministically, and SQLite invariants never exceed `5` guests.
2. **Negotiation Serialization Chaos (`T-CON-02`):** Fire overlapping `tracks/new`, `tracks/update`, and `tracks/close` events on a single `sessionId` with artificial `/renegotiate` delay. Assert strict FIFO SFU request ordering (0 concurrent in-flight mutations per `sessionId`, 0 unhandled `406`).
3. **SFU Partial Failure & Lost SDP Recovery (`T-CHA-01`):** Mock SFU returning HTTP `200` with 1 succeeded track + 1 `errorCode`, HTTP `410`/`425` `session_error`, `503`, and dropped `/renegotiate` responses. Assert good tracks are preserved, dead locators pruned, and broken sessions replaced with a higher `attemptId`.
4. **D1 Authoritative Gift Idempotency (`T-FIN-01`):** Send duplicate gift requests with identical `idempotencyKey` AND simulate `RoomDO` failure/eviction after D1 commit. Assert D1 debits sender and credits recipient **exact-once**, with zero orphaned DO-only balances (S8).
5. **Viewer Fan-Out & Egress Budget Check (`T-FAN-01`):** Join viewer to a full `1+5` room. Assert `subSessionId` requests only the explicitly authorized viewer tracks (S9) and compute `projected_egress_gb` per 1,000 viewer-hours.

### 4. Load & Profiling Execution Procedure (Tier 4)
1. **Separate Control Plane vs. Media Plane:** Benchmark Worker + `RoomDO` WebSocket broadcast latency + D1 gift TPS independently from SFU media egress so bottlenecks are isolated.
2. **Step Load Ramp:** Ramp synthetic room viewers (e.g., 100 -> 500 -> 2,000+ WS connections per room or sharded fan-out) while running `1+5` stage churn (promotions/demotions every 15–30s).
3. **Profile Hotspots:** Capture CPU and allocation profiles using `workers-profiling` and Workers Observability traces; identify `RoomDO` JSON serialization, SQLite query, or broadcast bottlenecks.
4. **Device Soak:** Run physical iOS and mid-tier Android Dev Builds in a `1+5` staging room for >= 30 minutes recording `RTCStatsReport` (`fps`, `framesDropped`, `jitterBufferDelay`, `bytesReceived`) and thermal/battery degradation.

## Official Documentation References
- [Workers Vitest Integration](https://developers.cloudflare.com/workers/testing/vitest-integration/)
- [Workers Observability](https://developers.cloudflare.com/workers/observability/)
- [Workers Rate Limiting Binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
- [Realtime SFU Observability](https://developers.cloudflare.com/realtime/sfu/observability/)
- [Realtime SFU Error Codes](https://developers.cloudflare.com/realtime/sfu/observability/error-codes/)
- [Realtime SFU Limits](https://developers.cloudflare.com/realtime/sfu/platform/limits/) & [Pricing](https://developers.cloudflare.com/realtime/sfu/platform/pricing/)
- [Rules of Durable Objects](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/)
- [D1 Client API](https://developers.cloudflare.com/d1/build-with-d1/d1-client-api/)
- [MDN RTCStatsReport](https://developer.mozilla.org/en-US/docs/Web/API/RTCStatsReport)

## Failure Modes and Debugging Procedures

| Symptom | Root Cause | Diagnostic Steps | Recovery Procedure |
| :--- | :--- | :--- | :--- |
| Vitest DO/D1 tests hang or leak storage | Unawaited `ctx.waitUntil()`, open WS, or unapplied D1 migrations | Check `@cloudflare/vitest-pool-workers` isolated storage teardown logs | Await/close all sockets and background promises; apply D1 migrations in test setup. |
| False green on SFU tests | Over-permissive mock accepting unserialized calls or JSON body on `sessions/new` | Add strict contract assertions in SFU test double (empty body on `sessions/new`, FIFO lock check) | Reject out-of-order `/renegotiate` or concurrent session calls in the mock itself. |
| Room DO CPU spike under viewer burst | Full room state re-serialized per viewer on every chat/join event | Run `workers-profiling` CPU profile on `RoomDO` | Pre-serialize broadcast JSON once per event, batch presence deltas, and keep WS messages small. |
| Staging E2E passes on Wi-Fi, fails on cellular | Missing/expired TURN credentials or strict NAT blocking UDP | Check `RTCPeerConnection.getStats()` `candidate-pair` (`relay` vs `srflx`) and TURN TTL | Verify backend TURN credential generation (`turn.cloudflare.com` UDP/TCP/TLS) and retry policy. |

## Acceptance Criteria
1. Every backend PR passes Tier 1–2 tests covering `T-SEC-01..05`, `T-CON-01..02`, `T-CHA-01`, `T-FIN-01`, and `T-FAN-01` with **zero skipped or relaxed assertions**.
2. Every release/media PR includes Tier 3 staging physical-device iOS & Android `RTCStatsReport` evidence.
3. Scale claims include Tier 4 stepped load results, `workers-profiling` measurements, and projected SFU egress math.
4. Every verification report cites exact commands run after the final edit, target environment, and observed counts (S10).

## Explicit Prohibitions
- **NEVER invent test APIs, Wrangler/Vitest flags, or benchmark numbers**; only report observed command outputs and real measurements.
- **NEVER claim a feature works without a reproducible test run after the final edit** (S10).
- **NEVER treat mocked-SFU unit tests as proof of real WebRTC SDP, ICE, TURN, or codec behavior.**
- **NEVER run load or chaos tests against production SFU apps or production D1 databases.**
- **NEVER skip negative authorization (`403`) or secret-leak (`S7`) assertions.**
- **NEVER accept DO-only financial test assertions (S8) or unconditional 6-video-per-viewer fan-out without explicit sign-off (S9).**
