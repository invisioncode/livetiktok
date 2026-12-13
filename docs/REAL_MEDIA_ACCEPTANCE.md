# Real Media Acceptance Test Protocol (Phase 7 — Cloudflare Realtime SFU)

**Status:** Procedure Ready — **NOT EXECUTED** (requires real Cloudflare `SFU_APP_ID` / `SFU_APP_SECRET`, `TURN_KEY_ID` / `TURN_KEY_API_TOKEN`, deployed staging Worker, and physical Android/iOS binaries).  
**Rule:** Unit and Workers Runtime tests using `mockSfuFetch` prove state machines and signaling contracts ONLY. Production release requires executing this protocol against live Cloudflare Realtime SFU + TURN servers and recording actual metrics below.

---

## 1. Prerequisites

1. **Staging Backend Deployed (`apps/api`):**
   - `node scripts/verify-deploy-config.mjs --env staging` passes with zero errors.
   - Staging Worker has real secrets via `wrangler secret put`: `SFU_APP_ID`, `SFU_APP_SECRET`, `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`, `JWT_SECRET`, `ROOM_TOKEN_SECRET`.
   - `GET https://<STAGING_API>/health` returns HTTP `200` with `checks.d1`, `checks.kv`, `checks.r2`, `checks.sfuConfigured`, `checks.turnConfigured`, `checks.secretsConfigured` all `true`.
   - Emergency kill-switch (`admissionDisabled`) is `false`.
2. **Client Test Fleet:**
   - **Mobile Devices:** At least 2 physical Android phones (`android-preview` release APK from Codemagic) and 2 physical iPhones (`ios-preview` Ad-Hoc IPA or `ios-development` Dev Build from Codemagic) with working cameras and microphones.
   - **Browser / Load Clients (`apps/feasibility-web`):** Deployed staging `feasibility-web` or Chromium headless browser tabs to scale up to **1 host + 5 guests (6 publishers) + 20 viewers** across **2 independent concurrent rooms**.
   - **Baseline Control Probe:** Run staging API handshake check first:
     ```powershell
     $env:API_BASE_URL = "https://<STAGING_API>"
     node scripts/staging-media-proof.mjs
     ```

---

## 2. Mandatory Acceptance Scenarios & Pass Criteria

Execute every scenario sequentially on **Staging** and record **Pass / Fail** + evidence:

| ID | Scenario | Exact Procedure | Pass Criteria | Result |
| :--- | :--- | :--- | :--- | :--- |
| **RM-01** | Room Live Gate | Host creates Room A, grants camera+mic permissions, creates SFU publisher session (`POST /media/publish`), receives ICE/DTLS connected, confirms `RoomDO` enters `LIVE`. | Room is `INITIALIZING` before SFU publish succeeds and transitions to `LIVE` only after real tracks publish. | `NOT RUN` |
| **RM-02** | Multi-Guest Invite & Accept | Host invites Guest 1 from stage panel -> Guest 1 receives invitation over WebSocket/notifications -> accepts -> acquires stage slot -> publishes camera + mic. | Host & viewers receive Guest 1 video+audio within <= 5s; Guest 1 appears in `stageMembers`. | `NOT RUN` |
| **RM-03** | Viewer Request & Approval + Capacity Cap | Viewer sends stage join request -> Host approves Guests 2..5 (total **1 Host + 5 Guests = 6 publishers**). Guest 6 (7th publisher) requests/joins. | All 6 real cameras+mics render concurrently with real audio/video; 7th promotion/join is blocked (`STAGE_FULL` / `409`). | `NOT RUN` |
| **RM-04** | 20 Concurrent Viewers & Policy Switching | Connect 20 viewers to Room A (mix of mobile + feasibility-web). Test subscription under `host_only`, `active_speaker`, and `all_stage` modes; verify viewers never publish cam/mic tracks. | 20 viewers receive authorized media matching room policy; zero `POST /media/publish` succeeds for `VIEWER` (`403`); media connection success rate >= 95%. | `NOT RUN` |
| **RM-05** | Room Isolation (2+ Concurrent Rooms) | While Room A has 6 publishers + 20 viewers, Host B starts Room B with Guest B1 + Viewers B1..B5. | Room A and Room B operate independently; chat, invitations, tracks, and SFU sessions never cross rooms. | `NOT RUN` |
| **RM-06** | Guest Leave & Host Remove + Track Cleanup | Guest 2 taps **Leave Stage**. Host taps **Remove Guest** on Guest 3. | SFU `PUT /sessions/:id/tracks/close` executes; removed tracks disappear on all subscribers; slots free cleanly for replacement Guest 6; zero zombie video tiles. | `NOT RUN` |
| **RM-07** | Guest Disconnect & Reconnect | Force-kill or airplane-mode Guest 4 for 5 seconds, restore network, reopen Live Room and rejoin stage. | WebSocket + SFU session recover cleanly; Guest 4 republishes audio/video without deadlocks (`RENEGOTIATION_PENDING` clears). | `NOT RUN` |
| **RM-08** | Host Network Loss & Recovery | Disable network on Host A for 10 seconds during live broadcast, then restore network within host grace period. | Room enters reconnecting/grace state per policy without corrupting state; Host A re-attaches publisher session and resumes stream. | `NOT RUN` |
| **RM-09** | Wi-Fi -> 4G/5G Handoff | On physical Android and iOS guest/viewer phones, toggle Wi-Fi OFF during active stream so OS switches to cellular 4G/5G. | Client triggers ICE restart / reconnect; media resumes within documented reconnect threshold. | `NOT RUN` |
| **RM-10** | Forced TURN Relay (`iceTransportPolicy: "relay"`) | Force `relay`-only ICE policy on 1 physical Android + 1 physical iOS client against short-lived credentials from `POST /api/v1/media/turn-credentials`. | Selected candidate pair reports `candidateType === "relay"`; two-way audio + video succeed behind strict NAT/firewall. | `NOT RUN` |
| **RM-11** | End Room & Full Resource Cleanup | Host taps **End Live** on Room A and Room B. Also check Admin Dashboard monitor. | All SFU tracks closed, WebSockets disconnected cleanly, native camera/microphone hardware released (OS indicator off), D1 records `ENDED` with `ended_at`. | `NOT RUN` |

---

## 3. Telemetry & `RTCStatsReport` Collection Template

Record measured numbers directly from `chrome://webrtc-internals`, `apps/feasibility-web` stats panel, or native `RTCPeerConnection.getStats()` on Android & iOS (never estimate or fabricate values):

| Metric | Target / Guardrail | Room A (Mobile Android) | Room A (Mobile iOS) | Room A (20-Viewer Load) | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Connection Success Rate** | `>= 95%` | _Pending_ | _Pending_ | _Pending_ | `(connected / attempted) * 100` |
| **Time to First Frame (TTFF)** | `< 3000 ms` | _Pending_ | _Pending_ | _Pending_ | Join tap -> first decoded video frame |
| **Audio Latency / Jitter** | `< 200 ms` / `< 30 ms` | _Pending_ | _Pending_ | _Pending_ | `jitter` from `inbound-rtp` audio |
| **Video Bitrate (Publish / Recv)** | `360p-540p` within budget | _Pending_ | _Pending_ | _Pending_ | `bytesSent` / `bytesReceived` delta kbps |
| **Packet Loss (%)** | `< 2%` steady state | _Pending_ | _Pending_ | _Pending_ | `packetsLost / packetsReceived` |
| **RTT (ms)** | `< 250 ms` | _Pending_ | _Pending_ | _Pending_ | `currentRoundTripTime * 1000` |
| **ICE Candidate Pair Type** | `host` / `srflx` / `relay` | _Pending_ | _Pending_ | _Pending_ | Must show `relay` under RM-10 |
| **Network Handoff Reconnect Time** | `< 8000 ms` | _Pending_ | _Pending_ | _Pending_ | Wi-Fi off -> media resumed on 4G/5G |
| **Total SFU Egress (Test Run)** | Checked vs Cloudflare quota | _Pending_ | _Pending_ | _Pending_ | Verify in Cloudflare Realtime Dashboard |
| **Worker / Client Error Logs** | `0` uncaught 5xx / native crash | _Pending_ | _Pending_ | _Pending_ | Include Worker `requestId`s if non-zero |

---

## 4. Sign-Off Gate

- **Sign-off blocked until:** All `RM-01`..`RM-11` pass on real staging Cloudflare Realtime SFU with physical Android & iOS builds and telemetry table is populated with measured data.
