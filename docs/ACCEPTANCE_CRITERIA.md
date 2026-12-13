# Production Acceptance Criteria (Go / No-Go Gates)

A release candidate MUST pass **ALL** mandatory criteria below before declaring **PRODUCTION READY**. Passing mocked Workers tests alone does **not** satisfy Gate C or Gate D.

## Gate A — Codebase, Security & Static Integrity
- [ ] All workspaces pass `npm run typecheck` with exit code `0`.
- [ ] `npm run test:unit` and `npm run test:workers` pass with zero skipped assertions.
- [ ] Static scans confirm `0` backend secrets (`SFU_APP_SECRET`, `TURN_KEY_API_TOKEN`, `JWT_SECRET`, `ROOM_TOKEN_SECRET`, `ADMIN_BOOTSTRAP_SECRET`) in mobile or web builds.
- [ ] Native mobile tokens (`accessToken`, `refreshToken`) persist encrypted via `expo-secure-store` (not in-memory `Map`) and revoke cleanly on logout.
- [ ] Production builds of mobile, admin, and feasibility-web fail fast if pointed at `localhost` and omit dev-only quick-login bypasses.

## Gate B — Cloudflare Environment & Configuration Integrity
- [ ] `node scripts/verify-deploy-config.mjs --env <staging|production>` exits `0` with zero placeholder D1/KV IDs, zero `.example` domains, and separate staging/production resources.
- [ ] `GET /health` reports `ok: true` with `checks.d1`, `checks.kv`, `checks.r2`, `checks.sfuConfigured`, `checks.turnConfigured` all `true` without leaking secret values.
- [ ] D1 migration `0001_initial.sql` applied remotely with a verified pre-migration SQL export backup.
- [ ] Admin origin protected by Cloudflare Access + D1 `system_role === 'ADMIN'`.

## Gate C — Native Binary Builds & Device Verification
- [ ] Codemagic produces installable Android Preview `.apk` and signed Play Store `.aab` without Expo Go.
- [ ] Codemagic produces signed iOS Preview `.ipa` (Ad-Hoc) and App Store/TestFlight `.ipa` on `mac_mini_m2`.
- [ ] Physical Android device and physical iPhone verified for camera, microphone, speaker/Bluetooth audio, background/foreground camera pause/resume, and network switching.

## Gate D — Real Cloudflare Realtime SFU Media Proof (Tier 3/4)
- [ ] `1 host + 5 guests` publish real camera + microphone simultaneously to Cloudflare Realtime SFU (`rtc.live.cloudflare.com`).
- [ ] `>= 20 viewers` subscribe to authorized stage tracks across `>= 2` independent concurrent rooms.
- [ ] Invite, accept/reject, stage leave, host disconnect (`45s` grace + recovery), guest remove, and forced TURN relay paths verified with recorded telemetry (`connection success rate`, `TTFF`, `RTT`, `packet loss`, `bitrate`, `ICE candidate type`, `reconnect time`, `SFU egress`, error logs).
