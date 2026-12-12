# Phase 0 Audit Report & Implementation Proposal

**Project:** JSM Themes Instagram Expo UI Kit — Full Stack Reconstruction  
**Audit Date:** 2026-12-12  
**Gate Verdict:** **`STOP — INSUFFICIENT EVIDENCE FOR COMPLETE INVENTORY`**

---

## 1. Phase 0 Audit Verdict

Per **Section 3 (Phase 0)** and **Rule 10** of the Master Project Directive, large-scale implementation is **STOPPED** at the Phase 0 gate.

### What Is Verified
- `6` WebP showcase sheets (`2.png`–`7.png`) containing **`119` phone frames** (`60` Light + `59` Dark) were audited frame-by-frame.
- Deduplication yields **`36` unique full screens (`SCR-001`–`SCR-036`) + `7` modal/bottom-sheet/popover overlays (`MOD-001`–`MOD-007`) = `43` distinct UI surfaces**.
- Core end-to-end visual flows are clear for: Onboarding/Auth/OTP Recovery, Home Feed & Stories, Comments & Activity, DM Inbox/Requests/Chat, Search/Explore & Audio/Hashtag/Location Detail, Shorts Player, Own Profile/Multi-Account/Edit Profile, Settings hub, Archive, Your Activity hub, QR Code, Close Friends, and Favorites.

### Why Reference Material Is Insufficient to Proceed Blindly
1. **Missing Reference Artifacts (`GAP-P0-01`):** No `1.png`, no individual screen PNGs, no APK/IPA/live preview, no recordings, no Figma/design tokens, no fonts, and no raw SVG/icon/illustration assets.
2. **Missing Content Creation Flows (`GAP-P0-02`):** `MOD-005` (`Post`, `Story`, `Shorts`, `Live`) and `SCR-028` (`Crop Profile Image`, `Tag People`, `Rename Audio`, `Add Location`, `Advanced Settings`, `Save Draft`) have **0** capture, picker, editor, or draft screens.
3. **25+ Dead-End Referenced Screens (`GAP-P0-03`):** `Settings` (`8` child screens), `Your Activity` (`8` child screens), `Single Post Detail`, `Followers`/`Following`, `Highlights` viewer/editor, `Saved`, `Information Center`, `Report`/`Block`/`Restrict` dialogs, `Scan QR Code`, `New Message`, and `Remix this Shorts` have zero screenshots.
4. **Unspecified RTC Media Transport (`GAP-P0-04`):** `SCR-018` (Voice Call), `SCR-019` (Video Call), and `MOD-005` (`Live`) require a WebRTC SFU/TURN stack not specified in `NestJS + PostgreSQL + Redis/BullMQ + S3`.
5. **Zero Admin Specs (`GAP-P0-05`):** No wireframes or admin permissions spec exist for the Next.js Admin portal.
6. **Stack & Asset Clarifications (`GAP-P1-02`, `GAP-P1-03`, `GAP-P1-04`):** Asymmetric missing Light/Dark frames (`5` screens), `"TikTok"` header artifact in `6.png R5C5`, trademarked `"Instagram"` branding, and workspace `.agents/skills/` mismatch (currently configured for Cloudflare Workers/Realtime SFU).

---

## 2. Decision Gate Options for User Approval

Choose how to unblock **Phase 1**:
- **Option A — Supply Missing Reference Artifacts First (Recommended):** Provide the Figma file / full UI-kit package (`1.png`, missing creation/settings/activity screens, SVG icons, illustrations, font files) so we complete the remaining screens in `SCREEN_INVENTORY.md` before scaffolding.
- **Option B — Proceed with Verified 43-Surface Core Scope + Explicit Deferrals:** Approve starting Phase 1–6 strictly on the `43` verified surfaces (`SCR-001`–`SCR-036`, `MOD-001`–`MOD-007`) while:
  1. Explicitly deferring/excluding unscreened child settings/activity/creation screens (or approving minimal picker/upload flows for `Post`/`Story`/`Shorts`).
  2. Deciding how to handle `SCR-018`/`SCR-019` (Calls) & `Live` (add WebRTC SFU/TURN vs. defer).
  3. Confirming branding (white-label vs. `Instagram` UI-kit study) and UI typo handling (`Not Interest`, `Crop Profile Image`).
  4. Confirming workspace pivot from Cloudflare skills to NestJS/Prisma/PostgreSQL/Redis/S3/Next.js/Expo.

---

## 3. Proposed Phase 1 Monorepo Architecture (Pending Approval)

```text
e:\tiktok\
├── apps/
│   ├── mobile/          # Expo + Expo Router + TypeScript strict + Native Dev Build
│   ├── api/             # NestJS + TypeScript strict + OpenAPI + BullMQ + WebSocket gateway
│   └── admin/           # Next.js App Router + TypeScript strict (evidence-scoped Admin)
├── packages/
│   ├── contracts/       # Shared Zod/DTO schemas, OpenAPI client types, WS event contracts
│   ├── database/        # Prisma schema, PostgreSQL migrations, deterministic seed scripts
│   ├── shared/          # Pure domain constants, pagination/error helpers
│   ├── ui-tokens/       # Light/Dark color, typography, spacing, radius tokens (from Phase 0)
│   └── config/          # Shared ESLint, Prettier, TSConfig bases
├── infrastructure/      # Docker Compose (Postgres, Redis, MinIO S3), env templates, Nginx/CI
└── documentation/       # Phase 0-6 docs, OpenAPI exports, traceability & test reports
```

---

## 4. Proposed Phase 3 & Phase 4 Scopes (Strictly Evidence-Driven)

### 4.1 NestJS Backend Modules (Tied Only to Verified Surfaces)
- **`auth`**: Email/password registration (`SCR-004`), login (`SCR-005`), OAuth (`SCR-003`), OTP password reset (`SCR-006`–`SCR-008`), multi-account session switching (`MOD-006`), logout / logout-all (`SCR-031`).
- **`users`**: Profile onboarding (`SCR-009`), user profiles & own profile (`SCR-020`, `SCR-029`, `SCR-030`), QR payload (`SCR-034`), preferences (`Dark Theme` on `SCR-031`).
- **`relationships`**: Follow/unfollow (`SCR-010`, `SCR-014`, `SCR-020`, `SCR-023`), Close Friends (`SCR-035`), Favorites (`SCR-036`), Block/Restrict/Hide Story (`MOD-002`).
- **`posts`**: Home feed (`SCR-011`), Explore (`SCR-021`), Archive/Unarchive (`SCR-032`), Likes, Bookmarks/Saved (`SCR-011`, `MOD-007`), Tagged posts (`SCR-020`, `SCR-029`).
- **`stories`**: Story tray & Story viewer (`SCR-011`, `SCR-012`), Story Highlights (`SCR-020`, `SCR-029`).
- **`shorts` & `discovery`**: Shorts vertical feed (`SCR-027`), Share to Shorts & Drafts (`SCR-028`), Audio detail & save (`SCR-024`), Hashtag detail & follow (`SCR-025`), Location detail (`SCR-026`), Recent & Tabbed Search (`SCR-022`, `SCR-023`).
- **`comments`**: Post comments (`SCR-013`) & Shorts comments (`MOD-003`) with replies and comment likes.
- **`messaging`**: DM Inbox (`SCR-015`), Message Requests (`SCR-016`), Chat Threads (`SCR-017`) + Redis-backed WebSocket gateway.
- **`notifications`**: Activity feed (`SCR-014`) generated asynchronously via BullMQ.
- **`moderation`**: User & Shorts reports (`MOD-002`, `MOD-004`) + Not Interested signals.
- **`media`**: S3-compatible presigned upload/download + BullMQ thumbnail/transcoding pipeline.
- **`calls` (`SCR-018`/`SCR-019`) & `live` (`MOD-005`)**: **BLOCKED pending RTC SFU/TURN decision (`GAP-P0-04`).**

### 4.2 Next.js Admin Portal (Minimal Verified Scope — Zero Invented Modules)
- **Admin Auth & RBAC:** `SUPER_ADMIN` / `MODERATOR` roles + immutable `admin_audit_logs`.
- **Report Queue:** Triage reports submitted from `MOD-002` (profiles) and `MOD-004` (shorts).
- **User & Account Moderation:** View profile metadata, suspend/ban, reset lockouts.
- **Content Moderation:** Inspect/remove reported Posts, Shorts, Comments, Audio, Hashtags, Locations.

---

## 5. Parallel Git Worktree Execution Strategy (Section 12)

1. **Stage 1 — Foundation & Contracts (Sequential Gate on `main`):**
   - `wt-foundation`: Monorepo scaffold, `infrastructure/` Docker Compose (Postgres, Redis, MinIO), `packages/config`, `packages/ui-tokens`, `packages/database` (Prisma schema), `packages/contracts` (OpenAPI/DTOs).
   - *Rule:* Merged & reviewed before parallel feature worktrees branch.
2. **Stage 2 — Parallel Track Worktrees (Strict File Ownership):**
   - `wt-api-core`: `apps/api` (`auth`, `users`, `relationships`, `media`, `moderation`, `notifications`).
   - `wt-api-social`: `apps/api` (`posts`, `stories`, `shorts`, `comments`, `discovery`, `messaging` WS).
   - `wt-mobile-auth-social`: `apps/mobile` (`SCR-001`–`SCR-017`, `MOD-001`, `MOD-003`–`MOD-005`).
   - `wt-mobile-profile-discovery`: `apps/mobile` (`SCR-020`–`SCR-036`, `MOD-002`, `MOD-006`, `MOD-007`).
   - `wt-admin`: `apps/admin` (Next.js RBAC, report queue, moderation, audit log).
3. **Stage 3 — Integration & Testing (`wt-qa`):**
   - Connect mobile to live APIs, strip all temporary fixtures, run API/DB/E2E/security suites and Android + iOS screenshot-regression tests against cropped reference frames from `2.png`–`7.png`.

---

## 6. Initial Traceability Matrix (All 43 Verified Surfaces)

| Screen ID | Surface Name | UI Implementation | API | Database | Test | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SCR-001` | Splash / Launch Screen | TBD | `auth` (refresh) | `sessions` | Visual + Unit | `NOT STARTED` |
| `SCR-002` | Onboarding Carousel | TBD | N/A | N/A | Visual + Component | `NOT STARTED` |
| `SCR-003` | Auth Entry ("Let's you in") | TBD | `auth/oauth` | `users`, `oauth_accounts` | Visual + Integration | `NOT STARTED` |
| `SCR-004` | Create Account (Sign Up) | TBD | `POST /auth/register` | `users`, `sessions` | Visual + API + DB | `NOT STARTED` |
| `SCR-005` | Login to Account (Sign In) | TBD | `POST /auth/login` | `users`, `sessions` | Visual + API + DB | `NOT STARTED` |
| `SCR-006` | Forgot Password — Method | TBD | `POST /auth/password-reset/request` | `otp_codes` | Visual + API | `NOT STARTED` |
| `SCR-007` | Forgot Password — OTP | TBD | `POST /auth/password-reset/verify-otp` | `otp_codes` | Visual + API + Sec | `NOT STARTED` |
| `SCR-008` | Create New Password | TBD | `POST /auth/password-reset/confirm` | `users`, `sessions` | Visual + API + DB | `NOT STARTED` |
| `MOD-001` | Congratulations Modal | TBD | N/A | N/A | Visual + E2E | `NOT STARTED` |
| `SCR-009` | Fill Your Profile | TBD | `PATCH /users/me/profile` | `users`, `media_assets` | Visual + API + DB | `NOT STARTED` |
| `SCR-010` | Follow Someone | TBD | `GET /users/suggestions`, `/follow` | `follows` | Visual + API + DB | `NOT STARTED` |
| `SCR-011` | Home Feed | TBD | `GET /feed/home`, `/stories/tray`, likes | `posts`, `likes`, `bookmarks` | Visual + API + E2E | `NOT STARTED` |
| `SCR-012` | Story Viewer | TBD | `GET /stories/:userId`, `/view`, `/react` | `stories`, `story_views` | Visual + API + DB | `NOT STARTED` |
| `SCR-013` | Post Comments | TBD | `GET/POST /posts/:id/comments` | `comments`, `comment_likes` | Visual + API + DB | `NOT STARTED` |
| `SCR-014` | Activity / Notifications | TBD | `GET /notifications` | `notifications` | Visual + API + DB | `NOT STARTED` |
| `SCR-015` | Direct Messages Inbox | TBD | `GET /conversations` | `conversations`, `participants` | Visual + API + E2E | `NOT STARTED` |
| `SCR-016` | Message Requests | TBD | `GET /conversations/requests` | `conversations` | Visual + API | `NOT STARTED` |
| `SCR-017` | DM Chat Thread | TBD | `GET/POST /conversations/:id/messages` + WS | `messages` | Visual + API + E2E | `NOT STARTED` |
| `SCR-018` | Voice Call | TBD | `BLOCKED (GAP-P0-04)` | `call_logs` (TBD) | Blocked | `BLOCKED — GAP-P0-04` |
| `SCR-019` | Video Call | TBD | `BLOCKED (GAP-P0-04)` | `call_logs` (TBD) | Blocked | `BLOCKED — GAP-P0-04` |
| `SCR-020` | Other User Profile | TBD | `GET /users/:username`, media tabs | `users`, `follows`, `highlights` | Visual + API + Sec | `NOT STARTED` |
| `MOD-002` | Other Profile Options Sheet | TBD | `POST /reports`, `/block`, `/restrict` | `reports`, `blocks`, `restrictions` | Visual + API + Sec | `NOT STARTED` |
| `SCR-021` | Search / Explore Grid | TBD | `GET /explore` | `posts`, `shorts` | Visual + API | `NOT STARTED` |
| `SCR-022` | Search — Active & Recent | TBD | `GET/DELETE /search/recent` | `recent_searches` | Visual + API | `NOT STARTED` |
| `SCR-023` | Search Results (Tabbed) | TBD | `GET /search?type=` | `users`, `audio_tracks`, `hashtags`, `locations` | Visual + API + DB | `NOT STARTED` |
| `SCR-024` | Audio Detail | TBD | `GET /audio/:id`, `/save` | `audio_tracks`, `saved_audio` | Visual + API | `NOT STARTED` |
| `SCR-025` | Hashtag Detail | TBD | `GET /hashtags/:tag`, `/follow` | `hashtags`, `hashtag_follows` | Visual + API | `NOT STARTED` |
| `SCR-026` | Location Detail | TBD | `GET /locations/:id` | `locations` | Visual + API | `NOT STARTED` |
| `SCR-027` | Shorts Vertical Player | TBD | `GET /shorts/feed`, `/like`, `/view` | `shorts`, `likes` | Visual + API + E2E | `NOT STARTED` |
| `MOD-003` | Shorts Comments Sheet | TBD | `GET/POST /shorts/:id/comments` | `comments`, `comment_likes` | Visual + API | `NOT STARTED` |
| `MOD-004` | Shorts More Options Sheet | TBD | `POST /reports`, `/not-interested`, `/save` | `reports`, `bookmarks` | Visual + API | `NOT STARTED` |
| `MOD-005` | Create Content Popover | TBD | `PARTIAL (GAP-P0-02/04)` | N/A | Visual | `NOT STARTED` |
| `SCR-028` | Share to Shorts (Composer) | TBD | `POST /shorts`, `/shorts/drafts`, S3 | `shorts`, `media_assets` | Visual + API + E2E | `NOT STARTED` |
| `SCR-029` | Own Profile | TBD | `GET /users/me`, media tabs | `users`, `posts`, `shorts` | Visual + API | `NOT STARTED` |
| `MOD-006` | Switch Account Sheet | TBD | `GET /accounts/summaries`, `/auth/switch` | `sessions` | Visual + Sec | `NOT STARTED` |
| `SCR-030` | Edit Profile | TBD | `PATCH /users/me` | `users` | Visual + API + DB | `NOT STARTED` |
| `MOD-007` | Own Profile Menu Sheet | TBD | N/A | N/A | Visual | `NOT STARTED` |
| `SCR-031` | Settings | TBD | `PATCH /users/me/preferences`, `/logout` | `user_preferences`, `sessions` | Visual + API + Sec | `NOT STARTED` |
| `SCR-032` | Post Archive | TBD | `GET /posts/archived`, `/unarchive` | `posts` | Visual + API + DB | `NOT STARTED` |
| `SCR-033` | Your Activity | TBD | Hub (`8` targets `GAP-P0-03`) | N/A | Visual | `NOT STARTED` |
| `SCR-034` | QR Code | TBD | Profile deep link payload | `users` | Visual + Component | `NOT STARTED` |
| `SCR-035` | Close Friends | TBD | `GET/PUT /users/me/close-friends` | `close_friends` | Visual + API + DB | `NOT STARTED` |
| `SCR-036` | Favorites | TBD | `GET/PUT /users/me/favorites` | `favorites` | Visual + API + DB | `NOT STARTED` |
