# Evidence Gaps & Risk Register — Phase 0

**Verdict:** **`STOP — INSUFFICIENT EVIDENCE FOR COMPLETE INVENTORY`**  
Per Rule 4 and Section 3 of the Master Project Directive, this register documents every missing artifact, unscreened flow, ambiguity, and conflict discovered during Phase 0.

---

## 1. P0 Blockers (Must Resolve Before Large-Scale Implementation)

### `GAP-P0-01`: Missing Reference Artifacts
- Only `6` composite WebP sheets (`2.png`–`7.png`) exist in `e:\tiktok\img\`.
- **Missing:** `1.png` (likely cover/summary or missing screens), individual full-resolution per-screen PNGs, Android APK / iOS IPA / Expo live preview, screen recordings, Figma source file, design tokens JSON, font files, SVG illustrations/icons, and official JSM Themes screen list / documentation.

### `GAP-P0-02`: Missing Content Creation, Capture & Draft Flows
- `MOD-005` exposes four creation modes (`Post`, `Story`, `Shorts`, `Live`), and `SCR-028` exposes `Crop Profile Image` [sic], `Tag People`, `Rename Audio`, `Add Location`, `Advanced Settings`, and `Save Draft`.
- **Missing:** `0` screens exist for camera capture, media library picker, photo/video filters/trimming, `Share to Post` composer, `Story` editor/stickers, `Live` broadcaster/viewer screens, Drafts list, or any of the 5 sub-screens inside `SCR-028`.

### `GAP-P0-03`: 25+ Referenced-but-Unseen Navigation Targets
Visible buttons/rows point to screens with zero visual evidence:
- **Settings (`SCR-031`):** `Follow and Invite Friends`, `Notifications`, `Privacy`, `Security`, `Ads`, `Account`, `Help`, `About`, plus Logout confirmation dialog.
- **Your Activity (`SCR-033`):** `Time Spent`, `Photos and Videos`, `Interactions`, `Account History`, `Recent Search`, `Link You've Visited`, `Recently Deleted`, `Download Your Information`.
- **Profile & Feed:** Single Post Detail, `Followers` / `Following` lists, Story Highlights viewer & `Add` highlight editor, `Switch to Professional Account` (`SCR-030`), `Saved` (`MOD-007`), `Information Center` (`MOD-007`), `Post Archive v` dropdown options (`SCR-032`).
- **Moderation & Discovery:** `Report...` flow (`MOD-002`, `MOD-004`), `Block` confirmation, `About this Account`, `Restrict`, `Hide Your Story`, `Scan QR Code` (`SCR-034`), Location `More Information` (`SCR-026`), `See All` sheets (`SCR-022`, `SCR-035`, `SCR-036`), `New Message` (`SCR-015`), `Message Requests` accept/decline/delete action view (`SCR-016`), `Remix this Shorts` (`MOD-004`).

### `GAP-P0-04`: Unspecified Real-Time Media Transport for Voice/Video Calls & Live
- `SCR-018` (Voice Call), `SCR-019` (Video Call), and `MOD-005` (`Live`) require real-time audio/video media transport (WebRTC SFU/TURN or third-party RTC SDK).
- The requested backend stack (`NestJS + PostgreSQL/Prisma + Redis/BullMQ + S3`) does **not** include an SFU/TURN server. Implementing calling or live streaming requires an explicit infrastructure decision (or scoping out of v1).

### `GAP-P0-05`: Zero Admin Panel (`Phase 4`) Reference Material
- No wireframes, admin roles, or management specifications exist for the Next.js Admin portal. Per Rules 2 & 3, Admin features must be strictly limited to workflows verified by the mobile audit unless additional Admin specs are supplied.

---

## 2. P1 High-Priority Gaps & Anomalies

### `GAP-P1-01`: Missing Loading, Empty, and Error States
- Out of `43` surfaces, only `SCR-001` shows a loading spinner and `SCR-004`/`SCR-005`/`SCR-008`/`SCR-009` show empty form inputs.
- **Missing:** Skeleton loaders, empty-state illustrations/copy (e.g., 0 posts, 0 followers, 0 messages, 0 search results), network error/retry banners, inline form validation errors, and permission-denied prompts across all screens.

### `GAP-P1-02`: Cross-Theme Screen Asymmetries
- **Light-only (missing Dark):** `SCR-013` (Post Comments — omitted from `5.png R5C5`), `SCR-032` (Post Archive — omitted from `7.png`).
- **Dark-only (missing Light):** `SCR-016` (Message Requests), `SCR-033` (Your Activity), `MOD-005` (Create Content Popover).

### `GAP-P1-03`: Reference Inconsistencies, Typos & Trademark Conflicts
- **Mixed Branding (`6.png R5C5`):** `MOD-005` background Home Feed header displays **`TikTok`** instead of **`Instagram`**.
- **Trademarked Brand Assets:** `SCR-001`, `SCR-011`, `SCR-029` use the **`Instagram`** name and gradient camera glyph. Confirm whether the reconstructed product should keep `Instagram` as a UI-kit study or use a custom white-label brand name/icon.
- **Terminology:** Short-form video uses **`Shorts`** (not `Reels`).
- **Copy/UI Bugs in Showcase:**
  - `"Not Interest"` (`MOD-004`) instead of `"Not Interested"`.
  - `"12M founds"` (`SCR-022`).
  - `"Angelina, Santa Carina"` (`SCR-023` Places) vs. `"Angelina, Santa Catarina"` (`SCR-026`).
  - `"Crop Profile Image"` label inside `Share to Shorts` (`SCR-028`, likely meant `"Crop Cover Image"`).
  - Hardcoded sample strings (`"December 22, 2024"`, `"12/27/1995"`, `"+6282******39"`, Lorem ipsum bios/captions).
  - `SCR-035` (`Close Friends`) and `SCR-036` (`Favorites`) swap grid positions between `4.png` (`R2C4`/`R2C5`) and `7.png` (`R2C5`/`R2C4`).

### `GAP-P1-04`: Workspace Stack Divergence
- `e:\tiktok\.agents\skills\` and `e:\tiktok\docs\skillset-verification-report.md` were created for an earlier **Cloudflare Workers / Durable Objects / D1 / R2 / KV / Realtime SFU** livestream platform task.
- This new directive targets **Expo + NestJS + PostgreSQL + Prisma + Redis + BullMQ + S3 + Next.js**. Confirm whether `e:\tiktok` should pivot completely to the new stack and whether existing `.agents/skills/` should be updated/archived before Phase 1.

---

## 3. P2 Medium-Priority Business Rule & Technical Questions

| ID | Domain | Unknown Rule (`UNKNOWN – NEED EVIDENCE`) |
| :--- | :--- | :--- |
| `GAP-P2-01` | Auth & OAuth | Which OAuth providers (`Facebook`, `Google`, `Apple`) require live credentials vs. email/password only? How are OAuth accounts linked if email already exists? |
| `GAP-P2-02` | Password Reset | Which SMS & Email providers send the 4-digit OTP (`SCR-007`)? What is OTP TTL, max attempts, and how does `SCR-006` know masked phone/email before login? |
| `GAP-P2-03` | Multi-Account | `MOD-006` shows 5 simultaneous accounts with unread counts (`123 messages and 389 more`). Should mobile store up to 5 concurrent refresh tokens and aggregate badges? |
| `GAP-P2-04` | Media Pipeline | Video transcoding specs (HLS vs MP4, max duration, cover thumbnail extraction) for BullMQ + S3 workers. |
| `GAP-P2-05` | Maps (`SCR-026`) | Map provider (`react-native-maps` / Mapbox / static map image) and whether map is interactive or preview-only. |
| `GAP-P2-06` | `Switch to Professional Account` | `SCR-030` blue link — scope or defer? |
