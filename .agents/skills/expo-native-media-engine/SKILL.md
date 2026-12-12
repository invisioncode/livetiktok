---
name: expo-native-media-engine
description: >-
  Implements the mobile WebRTC media engine using React Native, Expo Development Builds,
  and react-native-webrtc for the 1-host + 5-guest livestream platform. Use when configuring
  native media modules, config plugins, iOS/Android audio sessions, permissions, or client
  SDP negotiation queues. Don't use for Cloudflare SFU backend APIs (use livestream-sfu-engineering),
  room state/D1 ledgers (use live-room-business-logic), or load/security testing (use
  realtime-load-security-testing).
---

# Expo Native Media Engine (React Native + Expo Development Build)

Implements the native mobile capture, playback, audio routing, and WebRTC client state machine for the TikTok-style livestream app using **Expo Development Builds** (`expo-dev-client` + Continuous Native Generation) and **`react-native-webrtc`**.

## Activation Criteria

### Positive Triggers
- Installing or configuring `react-native-webrtc`, `@config-plugins/react-native-webrtc`, custom Expo native media modules, or `app.json`/`app.config.*` native permissions.
- Configuring Expo Development Builds (`expo-dev-client`), `npx expo prebuild`, Metro `event-target-shim` compatibility, or EAS `development` build profiles.
- Managing iOS `AVAudioSession` (`RTCAudioSession`) or Android `AudioManager` / Bluetooth / speakerphone routing during viewer vs. stage guest transitions.
- Implementing client-side `RTCPeerConnection` lifecycle (`pubPC` vs. `subPC`), serialized SDP negotiation queues, `RTCView` rendering, camera/mic runtime permissions, or hardware decoder/thermal caps.

### Negative Triggers (Route Elsewhere)
- Cloudflare Realtime SFU HTTP API (`sessions/new`, `tracks/new`, `/renegotiate`), TURN secret generation, or backend fan-out policy -> use `livestream-sfu-engineering`.
- Room RBAC, stage seat allocation, WebSocket signaling backend, D1, R2, or KV -> use `live-room-business-logic`.
- Backend/security/load/chaos verification suites -> use `realtime-load-security-testing`.
- Expo Router screen navigation, styling tokens, or Reanimated UI overlays -> use `expo-router`, `expo-design-system`, `expo-animation`, and `expo-dev-client`.

### Preconditions
- **Expo Development Build Mandate (Explicit Project Override):** Upstream `expo-native-ui` advises *"Always try Expo Go first"* and `expo-overview` discusses Expo Go workflows. **For this project, Expo Go is strictly unsupported** for WebRTC media features because Expo Go does not bundle `react-native-webrtc` or custom native audio/video modules. Always use **Expo Development Builds** (`expo-dev-client`) and **real physical iOS/Android devices** for media validation.
- Detect the pinned Expo SDK, React Native, and `react-native-webrtc` versions in `package.json` before applying version-specific config or Metro rules.

## Architecture Boundaries & Hard Safeguards

| Component | Mobile Client Responsibility | Prohibited Responsibility |
| :--- | :--- | :--- |
| **Native Build & Permissions** | Expo Dev Client + `@config-plugins/react-native-webrtc`, runtime camera/mic prompts (only on stage promotion) | Assuming Expo Go compatibility or requesting camera/mic on viewer join |
| **Media Engine (`pubPC` / `subPC`)** | Separate `RTCPeerConnection`s for publishing vs. subscribing, FIFO SDP queue, `RTCView` rendering | Unserialized concurrent SDP calls or custom SFU routing |
| **Credentials & Signaling** | Short-lived user/room JWT + ephemeral TURN ICE creds fetched from Worker backend | Embedding `SFU_APP_SECRET`, Cloudflare API tokens, or `EXPO_PUBLIC_*` secrets (S7) |

Enforced project safeguards:
- **No custom SFU (S1) & no RealtimeKit (S2):** Mobile clients connect via `react-native-webrtc` to Cloudflare Realtime SFU through our Worker signaling layer—never import RealtimeKit or custom media relays.
- **Backend owns permissions (S3, S4, S6):** Client UI role state is display-only; only allocate `pubPC` or call `getUserMedia` after backend stage promotion grants publish capability.
- **Serialized SDP negotiation (S5):** Every `RTCPeerConnection` runs a strict client-side FIFO negotiation queue paired with the backend's per-session SFU lock.
- **Credential boundary (S7):** Never embed `SFU_APP_SECRET` or privileged credentials in JS bundles, native config, or `EXPO_PUBLIC_*` env vars.
- **Viewer fan-out & decoder protection (S9):** Audience viewers never decode all 6 stage video streams by default without an explicit product requirement, decoder capability check, and backend policy match.
- **Physical-device reproducible verification (S10):** Never claim camera, audio routing, codecs, or multi-tile video works based only on Expo Go, simulators, or emulators.

## Technical Procedures and Decision Trees

### 1. Native Setup & Build Decision Tree

```text
Inspect package.json & app.json/app.config.*
  ├── Are react-native-webrtc + @config-plugins/react-native-webrtc + expo-dev-client installed?
  │     ├── NO -> Install with `npx expo install` matching pinned Expo SDK; configure plugin
  │     │         permissions (iOS NSCameraUsageDescription, NSMicrophoneUsageDescription;
  │     │         Android CAMERA, RECORD_AUDIO, MODIFY_AUDIO_SETTINGS, BLUETOOTH_CONNECT).
  │     └── YES -> Verify native config synced via `npx expo prebuild --clean` (CNG).
  ├── Check Metro bundler resolution for pinned react-native-webrtc version:
  │     └── Apply `event-target-shim` Metro resolver override ONLY if bundling fails on pinned version.
  └── Running/testing media features?
        ├── Simulator / Emulator -> ONLY for UI layout & non-media signaling; NEVER claim media pass.
        └── Physical iOS & Android devices -> Build/install Dev Client (`npx expo run:ios|android` or EAS `development` profile).
```

### 2. Role-Driven Media Lifecycle (Viewer -> Stage Guest -> Viewer)

```text
Role Transition
  ├── JOIN AS VIEWER (Default)
  │     ├── Do NOT request Camera/Microphone permissions.
  │     ├── Configure audio session for playback (speaker output).
  │     └── Open subPC ONLY -> subscribe strictly to tracks authorized by backend viewer policy (S9).
  ├── PROMOTED TO STAGE_GUEST / HOST (Max 1+5)
  │     ├── Request runtime Camera + Microphone permissions (handle denial -> notify backend to release seat).
  │     ├── Switch audio session to playAndRecord (echo cancellation + speaker/Bluetooth routing).
  │     ├── Acquire local stream via mediaDevices.getUserMedia -> open separate pubPC.
  │     └── Run serialized publish negotiation via backend -> attach local & remote streams to RTCView.
  └── DEMOTED / KICKED / LEAVE STAGE
        ├── Stop every local MediaStreamTrack (`track.stop()`), remove/stop transceivers, close `pubPC`.
        ├── Notify/ack backend SFU `tracks/close` cleanup.
        └── Restore playback-only audio session (ensures iOS/Android camera & mic indicators turn off).
```

### 3. Client-Side Serialized SDP Negotiation Queue (S5)
Keep **independent FIFO promise queues** for `pubPC` and `subPC`. Tag every PeerConnection lifecycle with a monotonic `attemptId` so stale async callbacks from a replaced connection are discarded.

```text
enqueueNegotiation(pcRole: 'pub' | 'sub', attemptId, task)
  ├── Check attemptId === currentAttemptId[pcRole] -> if stale, abort immediately.
  ├── Wait for previous promise on queue[pcRole].
  ├── Execute operation atomically:
  │     ├── Client-initiated (publish): createOffer -> setLocalDescription -> POST backend -> apply SFU answer via setRemoteDescription.
  │     └── SFU-initiated (subscribe/update): receive SFU offer -> setRemoteDescription -> createAnswer -> setLocalDescription -> PUT backend /renegotiate -> await 200 OK.
  └── Verify signalingState === 'stable' before resolving queue slot.
```

### 4. Platform Audio, Hardware & Codec Guardrails
- **iOS (`AVAudioSession` / `RTCAudioSession`):** Configure `RTCAudioSession` cleanly between viewer playback and stage `playAndRecord`; handle audio interruptions (incoming phone calls) and route changes (Bluetooth/wired headset connect/disconnect); recognize iOS suspends camera capture when backgrounded without specialized background modes/VoIP entitlements.
- **Android (`AudioManager` & Decoder Limits):** Request runtime `RECORD_AUDIO`, `CAMERA`, and (API 31+) `BLUETOOTH_CONNECT` before `getUserMedia` / Bluetooth routing; cap simultaneous `RTCView` hardware video decoders on mid/low-end Android devices (e.g., pausing off-screen or non-active stage video tiles if policy permits); note Android 14+ foreground service types (`camera`/`microphone`) require explicit verification against pinned Android target SDK if background media is requested.
- **Mobile Simulcast Warning (Do Not Assume Browser Parity):** Do **not** assume W3C `addTransceiver(..., { sendEncodings })` produces working multi-RID `a=simulcast:send` SDP across both iOS and Android in `react-native-webrtc`. Verify the pinned `react-native-webrtc` version's native WebRTC release notes and inspect real generated SDP on physical iOS and Android devices before relying on mobile publisher simulcast.

## Official Documentation References
- [Expo Development Builds Introduction](https://docs.expo.dev/develop/development-builds/introduction/)
- [Create a Development Build](https://docs.expo.dev/develop/development-builds/create-a-build/)
- [Expo Config Plugins](https://docs.expo.dev/config-plugins/introduction/)
- [Expo Modules API Overview](https://docs.expo.dev/modules/overview/)
- [Continuous Native Generation (Prebuild)](https://docs.expo.dev/workflow/continuous-native-generation/)
- [react-native-webrtc Repository](https://github.com/react-native-webrtc/react-native-webrtc)
- [@config-plugins/react-native-webrtc](https://github.com/expo/config-plugins/tree/main/packages/react-native-webrtc)
- [MDN RTCPeerConnection](https://developer.mozilla.org/en-US/docs/Web/API/RTCPeerConnection)
- [MDN Perfect Negotiation](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Perfect_negotiation)
- [MDN RTCStatsReport](https://developer.mozilla.org/en-US/docs/Web/API/RTCStatsReport)
- [Cloudflare SFU Negotiation](https://developers.cloudflare.com/realtime/sfu/concepts/negotiation/)
- [Cloudflare SFU Limits](https://developers.cloudflare.com/realtime/sfu/platform/limits/)

## Failure Modes and Debugging Procedures

| Symptom | Root Cause | Diagnostic Steps | Recovery Procedure |
| :--- | :--- | :--- | :--- |
| `NativeModules.WebRTCModule` is null | Running in Expo Go or stale native binary after adding native deps | Confirm Dev Client binary vs. `package.json`; check `npx expo prebuild` output | Rebuild native Dev Client (`npx expo run:ios` / `run:android` or EAS `development` build). |
| Metro fails on `event-target-shim` | Version mismatch between RN and `react-native-webrtc` | Inspect Metro resolver stack trace and installed `event-target-shim` version | Add targeted `metro.config.js` `resolveRequest` override only for `react-native-webrtc`. |
| Black `RTCView` or no remote video | Wrong stream URL (`stream.toURL()`), codec mismatch, or Android hardware decoder exhaustion | Inspect `RTCPeerConnection.getStats()` (`inbound-rtp` `framesDecoded`, `bytesReceived`) and SDP `m=video` codecs | Verify `H.264`/`VP8` negotiation, ensure track active, and reduce concurrent decoded video tiles. |
| Audio routed to earpiece or muted after promotion | `AVAudioSession` / `AudioManager` stuck in playback or wrong mode | Check iOS `RTCAudioSession` category/mode and Android `BLUETOOTH_CONNECT` runtime grant | Re-apply stage audio session config after `getUserMedia` and on route-change events. |
| `InvalidStateError` in `setRemoteDescription` | Unserialized SDP overlap on `pubPC` or `subPC` | Log `signalingState` + `attemptId` for every queue entry | Route all SDP mutations through per-PC FIFO queue; discard stale `attemptId`s and recreate PC if wedged. |
| Camera/mic indicator stays on after demote | Local `MediaStreamTrack.stop()` not called before closing `pubPC` | Check active tracks on local `MediaStream` and `getSenders()` | Stop all local tracks first, clear `RTCView` stream, close `pubPC`, and reset audio mode. |

## Acceptance Criteria
1. App compiles and runs as an **Expo Development Build** on physical iOS and Android devices (zero reliance on Expo Go).
2. `VIEWER` join triggers zero camera/mic permission prompts and uses only `subPC` respecting the backend viewer fan-out policy.
3. Promoting a viewer to `STAGE_GUEST` cleanly acquires permissions, switches audio routing, publishes via `pubPC`, and renders `1 host + 5 guests` without negotiation collisions.
4. Demoting/kicking a guest stops local tracks, turns off OS camera/mic indicators, closes `pubPC`, and restores viewer audio routing.
5. `getStats()` captures on physical iOS and Android devices prove live media delivery (`bytesSent`/`bytesReceived`, `framesDecoded` > 0, no runaway decoder drops) across join, promote, demote, network switch, and background/foreground transitions (S10).

## Explicit Prohibitions
- **NEVER invent `react-native-webrtc`, Expo SDK, `AVAudioSession`, or `AudioManager` APIs**; verify against installed package types and official docs.
- **NEVER assume Expo Go supports `react-native-webrtc`** or custom native media modules.
- **NEVER assume browser WebRTC features (such as `sendEncodings` simulcast or Insertable Streams) work identically on mobile** without verifying pinned `react-native-webrtc` and testing on real devices.
- **NEVER implement a custom SFU** (S1) or confuse **Realtime SFU with RealtimeKit** (S2).
- **NEVER overlap SDP offer/answer operations on the same `RTCPeerConnection`** (S5).
- **NEVER embed `SFU_APP_SECRET` or privileged credentials in mobile code or `EXPO_PUBLIC_*` variables** (S7).
- **NEVER auto-subscribe viewer devices to all 6 stage video tracks without an explicit product requirement** (S9).
- **NEVER claim mobile media works based on simulator/emulator runs alone** (S10).
