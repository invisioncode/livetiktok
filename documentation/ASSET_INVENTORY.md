# Asset Inventory — JSM Themes Instagram Expo UI Kit

**Audit Status:** `PHASE 0 COMPLETE — ALL RAW SOURCE ASSETS MISSING`  
**Reference Folder:** `e:\tiktok\img\`

---

## 1. Reference Showcase Files Audited

> **Format Finding:** All 6 files in `e:\tiktok\img\` carry a `.png` filename extension, but RIFF headers confirm they are **WebP (`VP8`)** composite showcase grids. `1.png` is not present in the folder.

| File Name | Byte Size | Actual Format | Dimensions (W × H) | Theme | Grid & Frame Count |
| :--- | :---: | :---: | :---: | :--- | :--- |
| `1.png` | *(missing)* | — | — | — | Not present in `e:\tiktok\img\` |
| `2.png` | `328,308` B | WebP (`VP8`) | `2112 × 4186` px | Light | `5 × 5` = `25` frames |
| `3.png` | `593,208` B | WebP (`VP8`) | `2112 × 4186` px | Light | `5 × 5` = `25` frames |
| `4.png` | `181,714` B | WebP (`VP8`) | `2112 × 1720` px | Light | `2 × 5` = `10` frames |
| `5.png` | `312,694` B | WebP (`VP8`) | `2112 × 4126` px | Dark | `4 × 5 + 1 × 4` = `24` frames |
| `6.png` | `602,424` B | WebP (`VP8`) | `2112 × 4186` px | Dark | `5 × 5` = `25` frames |
| `7.png` | `156,350` B | WebP (`VP8`) | `2112 × 1738` px | Dark | `2 × 5` = `10` frames |

---

## 2. Observed Design Token Families (Exact Values `UNKNOWN – NEED EVIDENCE`)

Because no Figma file, stylesheet, or `ui-tokens` JSON was provided, exact hex codes, pixel spacing scales, border radii, and font-family files cannot be extracted authoritatively from lossy VP8 composites alone (`UNKNOWN – NEED EVIDENCE`). Observable token groups:

- **Light Theme Surfaces:** Clean white primary background, subtle cool-gray input/card fill, dark charcoal primary text, medium-gray secondary text, soft pink-tinted secondary button surfaces.
- **Dark Theme Surfaces:** Deep charcoal/slate primary background (not pure `#000000`), slightly elevated dark-slate input/card/sheet surfaces, white primary text, muted cool-gray secondary text.
- **Brand & Semantic Accents:**
  - **Primary Accent:** Coral-pink / rose-red (CTAs, active tabs, unread badges, active radio/checkboxes, verified/follow pills, spinner, QR screen gradient).
  - **Disabled / Secondary CTA:** Muted/desaturated coral (empty form submit buttons) and soft translucent rose (Light `Skip`/`Save Draft`/`Message` buttons).
  - **Text Link Accent:** Blue (`Switch to Professional Account`, `Clear All`, `Remove All`, `See All`, profile URLs, `Add or Switch Account`, `Logout`).
  - **Call Controls:** Coral/red hang-up, amber/yellow video toggle, blue speaker toggle (`SCR-018`, `SCR-019`).
  - **Gradient Brand Glyph:** Multi-stop purple/magenta/orange/yellow Instagram glyph (`SCR-001`, `SCR-011`, `SCR-029`).
- **Typography:** Clean geometric sans-serif (exact font family e.g. Urbanist / Plus Jakarta Sans / Inter / SF Pro is `UNKNOWN – NEED EVIDENCE`).

---

## 3. Illustrations Inventory (All `MISSING SOURCE VECTOR`)

| Asset ID | Observed Screen(s) | Visual Description | Format Needed | Status |
| :--- | :--- | :--- | :--- | :--- |
| `ILL-001` | `SCR-001` | Coral/pink confetti dots + Instagram gradient glyph | SVG / Lottie | `MISSING SOURCE VECTOR` |
| `ILL-002` | `SCR-002` (Slide 1) | Person riding/floating over dark path & coral pin accents | SVG | `MISSING SOURCE VECTOR` |
| `ILL-003` | `SCR-002` (Slide 2) | Two people exchanging floating message/media cards | SVG | `MISSING SOURCE VECTOR` |
| `ILL-004` | `SCR-002` (Slide 3) | Two characters jumping over large directional arrows | SVG | `MISSING SOURCE VECTOR` |
| `ILL-005` | `SCR-003` | Two black cat mascots above `"WELCOME"` stylized wordmark | SVG | `MISSING SOURCE VECTOR` |
| `ILL-006` | `SCR-006` | Person standing beside large coral security shield & server card | SVG | `MISSING SOURCE VECTOR` |
| `ILL-007` | `SCR-008` | Person standing beside smartphone displaying coral checkmark badge | SVG | `MISSING SOURCE VECTOR` |
| `ILL-008` | `MOD-001` | Circular coral checkmark badge with floating confetti particles | SVG | `MISSING SOURCE VECTOR` |

---

## 4. Iconography Inventory (All `MISSING SOURCE ICON PACK`)

Exact icon library (e.g., Iconly, Ionicons, Feather, or custom SVG set) is `UNKNOWN – NEED EVIDENCE`. Observable icon groups:
- **Bottom Tab Bar (5):** Home (outline/filled), Search (magnifier), Create (`+` inside coral circle / `X` when popover open), Shorts (clapperboard/play), Profile (person).
- **Navigation & Headers:** Back arrow (`←`), More (`...`), Dropdown chevron (`v`), Close (`X`), Edit pencil, Share paper-plane, Heart (outline & filled), Video camera, Phone receiver, `+` add.
- **Auth & Forms:** Envelope, Lock, Eye / Eye-slash, Calendar, Country flags (US), Checkmark box, Radio circle, Facebook / Google / Apple brand marks.
- **Feed, Shorts & Discovery:** Comment bubble, Bookmark ribbon, Spinning audio disc, Verified blue checkmark, Play-triangle badge, Search category tabs (Person, Mic/Music, `#`, Location Pin), Audio Play/Pause.
- **Menus & Profile (`MOD-002`, `MOD-004`, `MOD-007`, `SCR-031`, `SCR-033`):** Alert octagon (`Report`), Block slash, Info circle, Restrict, Eye-off (`Hide Your Story`), Link chain (`Copy URL`), Not-interested, Remix, Settings gear, Archive box, Activity clock/bars, QR code, Close Friends people-star, Favorites heart, Notifications bell, Privacy lock, Security shield, Ads chart, Account person, Help info, Dark theme moon/eye, Download arrow, Trash bin.
- **QR & Calls:** QR scanner frame (`SCR-034`), Call End `X`, Video Camera, Speaker Volume (`SCR-018`, `SCR-019`).

---

## 5. Media, Map & Font Assets

| Asset Category | Observed Usage | Status |
| :--- | :--- | :--- |
| **Font Files** | All UI typography (Light/Regular/Medium/SemiBold/Bold) | `MISSING SOURCE ASSET` (`UNKNOWN – NEED EVIDENCE`) |
| **User Avatars** | Stories tray, Feed cards, Comments, DM Inbox, Follow lists, Profiles | `MISSING SOURCE ASSET` (sample seed portraits only in showcase) |
| **Feed & Profile Photos** | Square/portrait photography on `SCR-011`, `SCR-020`, `SCR-021`, `SCR-029`, `SCR-032` | `MISSING SOURCE ASSET` |
| **Short Videos & Covers** | `SCR-020`, `SCR-021`, `SCR-024`–`SCR-028`, `SCR-012` | `MISSING SOURCE ASSET` (static showcase frames only) |
| **Audio Tracks & Album Art** | `SCR-023` (Audio tab), `SCR-024` (`01:37` preview), `SCR-027` ticker | `MISSING SOURCE ASSET` |
| **Map Tiles / Provider** | Embedded city map on `SCR-026` (Light & Dark variants) | `MISSING SOURCE ASSET` (map SDK provider `UNKNOWN – NEED EVIDENCE`) |
| **QR Matrix Generator** | `@john_doe` QR code card on `SCR-034` | Runtime QR library required (not a static image) |
