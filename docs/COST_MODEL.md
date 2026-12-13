# Infrastructure Cost Model & Quotas

**Reference Date:** 2026-12-12 (verified against `developers.cloudflare.com` pricing documentation).  
**Important:** Billing alerts do **not** automatically stop usage. This platform uses a KV emergency circuit-breaker (`emergency:admission_disabled`) to halt new rooms/sessions when thresholds are approached. **Livestreaming is never unlimited or permanently free.**

## 1. Current Cloudflare Free Tiers & Paid Rates

| Service | Free Tier | Paid Plan / Overage Rate |
| :--- | :--- | :--- |
| **Realtime SFU + TURN** | `1,000 GB/mo` shared egress (ingress is free; TURN->SFU not double-billed) | `$0.05 / GB` egress |
| **Workers** | `100,000` req/day, `10 ms` CPU/req | `$5/mo` base (`10M` req + `30M` CPU ms), then `+$0.30/M` req & `+$0.02/M` CPU ms |
| **Durable Objects (SQLite)** | `100,000` req/day (SQLite backend only) | `$0.15/M` req + active GB-s duration (WebSocket Hibernation avoids idle billing) |
| **D1** | `5M` rows read/day, `100k` rows written/day, `5 GB` storage | `$0.001/M` reads, `$1.00/M` writes, `$0.75/GB-mo` |
| **R2** | `10 GB/mo`, `$0` egress | `$0.015/GB-mo` (scheduled `$0.0185/GB-mo` effective Jan/Mar 2027), `$0` egress |
| **KV** | `100k` reads/day, `1k` writes/day, `1 GB` | `$0.50/M` reads, `$5.00/M` writes, `$0.50/GB-mo` |

## 2. Media Egress Projections (6 Stage Publishers @ `550 kbps` video + `48 kbps` Opus)

- **One full stage video+audio track:** `~598 kbps` ≈ **`0.269 GB/hr`** (`0.2475 GB/hr` video + `0.0216 GB/hr` audio).
- **Policy A — `ALL_STAGE_VIDEO` (6 video + 6 audio tracks per viewer):**
  - `3,300 kbps` video + `288 kbps` audio ≈ **`1.615 GB / viewer-hour`** (`~1.485 GB/hr` video alone).
  - `1` room × `20` viewers = **`~32.3 GB/hr`** (`1,000 GB` free tier covers `~31` room-hours/month).
  - `1,000` concurrent viewers = **`~1,615 GB/hr`** (exceeds `1,000 GB` in ~37 minutes; `$80.75/hr` at `$0.05/GB`).
- **Policy B (Default) — `HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO` (max 2 video + 6 audio):**
  - `1,100 kbps` video + `288 kbps` audio ≈ **`0.625 GB / viewer-hour`** (`~0.495 GB/hr` video + `0.13 GB/hr` audio; `~0.378 GB/hr` when host is active speaker).
  - `1` room × `20` viewers = **`~12.5 GB/hr`** (`1,000 GB` free tier covers `~80` room-hours/month).

## 3. Operational Guardrails & Emergency Controls
1. **Default video caps:** `360p–540p` (`<= 550 kbps`) per stage publisher; no default recording; no screen share in v1.
2. **Configurable Limits (`CONFIG_KV` `ops:guardrails:v1` & Admin Console):**
   - `maxActiveRooms` (default `50`), `maxViewersPerRoom` (default `500`), `maxStageCapacity` (default `6`).
   - `budgetWarningGb` (default `500 GB`) & `budgetHardCapGb` (default `950 GB`).
   - Live Admin Console (`/api/v1/admin/overview`) reports real `activeRooms`, `activeStagePublishers`, `activeViewers`, and analytical `estimatedHourlyEgressGb` without fabricating telemetry.
3. **Emergency circuit-breaker:** Set `CONFIG_KV` key `emergency:admission_disabled = "true"` (via Admin Console `PUT /api/v1/admin/guardrails` or Wrangler CLI) to reject new room creations & new SFU sessions (`HTTP 503`) immediately.
