# Test Plan & Verification Matrix

## Verification Tiers

| Tier | Runner & Environment | Proves | Cannot Prove |
| :--- | :--- | :--- | :--- |
| **Tier 1: Unit** | Vitest (`packages/media-protocol`) | Per-session FIFO SDP queue ordering, `attemptId` fencing, subscription policy track selection | DO SQLite atomicity, live WebRTC |
| **Tier 2: Workers Runtime** | Vitest + `@cloudflare/vitest-plugin` (Miniflare DO SQLite, D1, R2, KV, mocked SFU) | `1+5` seat race atomicity, DO alarms, RBAC `403` guards, IDOR/nonce replay, SFU `406`/`410`/`425`/partial-batch recovery, chat isolation | Live SFU edge latency, real ICE/TURN, mobile codecs |
| **Tier 3: Staging Feasibility & E2E** | Deployed/local Worker + staging SFU `appId` + `feasibility-web` + physical iOS/Android Expo Dev Builds | Real WebRTC 6-publisher + 20-viewer media, `RTCStatsReport`, iOS/Android audio routing, network switching | High-viewer control-plane saturation |
| **Tier 4: Load & Profiling** | Multi-room stepped load + `workers-profiling` | Concurrent room stability, DO WebSocket fan-out CPU/memory, measured egress GB/hr | Physical thermal degradation without device soak |

## Phase 1 Acceptance Criteria (10-Point Feasibility Proof)
1. 6 independent real WebRTC publishers (`1` host + `5` guests) publish audio/video to the same room simultaneously.
2. At least 20 viewer clients join and receive authorized stage media.
3. Viewers cannot publish tracks (`403` before any SFU API call).
4. Host can approve a viewer's guest request and the guest publishes media.
5. Host can reject a guest request cleanly.
6. Host can remove an active guest; SFU tracks close and the slot becomes reusable.
7. Guest can leave the stage and reconnect after network drop.
8. Host disconnect enters `HOST_RECONNECTING` grace window (`45s`) and either recovers on reconnect or ends cleanly on alarm expiry.
9. Multiple rooms operate concurrently with zero cross-room state bleed.
10. Simultaneous participant changes do not cause unhandled `406` SDP race failures.
