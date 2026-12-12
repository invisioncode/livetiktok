# Screen Inventory — JSM Themes Instagram Expo UI Kit

**Audit Status:** `STOP — INSUFFICIENT EVIDENCE FOR COMPLETE INVENTORY`  
**Reference Source:** `e:\tiktok\img\` (`2.png`, `3.png`, `4.png`, `5.png`, `6.png`, `7.png` — all WebP VP8 composite sheets with `.png` extensions; no `1.png`, APK, video, Figma, or docs provided)  
**Total Mockup Frames Audited:** **119** (`60` Light Mode + `59` Dark Mode)  
**Deduplicated Surfaces:** **36 Unique Screens (`SCR-001`–`SCR-036`) + 7 Overlays/Modals/Sheets (`MOD-001`–`MOD-007`) = 43 Distinct UI Surfaces**

---

## 1. 119-Frame Reconciliation Summary

| Reference File | Theme | Grid Layout | Frame Count | Mapped IDs | Missing Counterpart / Notes |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `2.png` | Light | `5 × 5` (`R1C1`–`R5C5`) | 25 | `SCR-001`–`SCR-013`, `MOD-001` | Complete 25 frames |
| `3.png` | Light | `5 × 5` (`R1C1`–`R5C5`) | 25 | `SCR-013`–`SCR-015`, `SCR-017`–`SCR-027`, `MOD-002`–`MOD-004` | Omits `SCR-016` (Message Requests) and `MOD-005` (Create Popover) |
| `4.png` | Light | `2 × 5` (`R1C1`–`R2C5`) | 10 | `SCR-028`–`SCR-032`, `SCR-034`–`SCR-036`, `MOD-006`, `MOD-007` | Omits `SCR-033` (Your Activity) |
| `5.png` | Dark | `4 × 5` + `1 × 4` (`R1C1`–`R5C4`) | 24 | `SCR-001`–`SCR-012`, `MOD-001` | Omits `SCR-013` (Post Comments); no `5.png R5C5` frame |
| `6.png` | Dark | `5 × 5` (`R1C1`–`R5C5`) | 25 | `SCR-014`–`SCR-027`, `MOD-002`–`MOD-005` | Includes `SCR-016` and `MOD-005` (`TikTok` header artifact in `R5C5`) |
| `7.png` | Dark | `2 × 5` (`R1C1`–`R2C5`) | 10 | `SCR-028`–`SCR-031`, `SCR-033`–`SCR-036`, `MOD-006`, `MOD-007` | Omits `SCR-032` (Post Archive); swaps `SCR-035` & `SCR-036` positions vs `4.png` |

---

## 2. Unique Screens (`SCR-001`–`SCR-036`)

### `SCR-001` — Splash / Launch Screen
- **Reference Image:** `2.png R1C1` (Light), `5.png R1C1` (Dark) — 2 frames.
- **UI Components:** Centered gradient Instagram-style camera glyph surrounded by floating coral/pink confetti dots; bottom-center segmented coral circular loading spinner.
- **Navigation Entry and Exit:** Entry: Cold app launch. Exit: Auto-transitions to `SCR-002` (first launch) or `SCR-011` (authenticated) — exact condition `UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** None (passive splash indicator).
- **Loading, Empty, and Error States:** Loading: Bottom circular spinner shown. Empty/Error: `UNKNOWN – NEED EVIDENCE` (no offline/retry UI shown).
- **Required Backend Operations:** Session token validation / refresh (`UNKNOWN – NEED EVIDENCE` whether splash awaits network check).
- **Evidence Confidence:** Medium (visual clear; routing timeout/auth check unverified).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-002` — Onboarding Carousel
- **Reference Image:** `2.png R1C2`, `2.png R1C3`, `2.png R1C4` (Light); `5.png R1C2`, `5.png R1C3`, `5.png R1C4` (Dark) — 6 frames (3 slides × 2 themes).
- **UI Components:** Top monochrome/coral vector illustration; bold title (`"The Best Social Media App of the Century"`, `"Let's Connect with Everyone in the World"`, `"Everything You Can Do in the App"`); Lorem ipsum subtitle; 3-dot pager indicator (active coral pill + 2 muted dots); full-width coral `Next` pill button; secondary pale-coral `Skip` pill button.
- **Navigation Entry and Exit:** Entry: `SCR-001`. Exit: `Next` advances slide 1→2→3→`SCR-003` (`UNKNOWN – NEED EVIDENCE` whether slide 3 changes button label to `Get Started`); `Skip`→`SCR-003`.
- **Observable Interactions:** Horizontal slide progression, `Next` tap, `Skip` tap.
- **Loading, Empty, and Error States:** None applicable (static local slides); error state N/A.
- **Required Backend Operations:** None (client-local onboarding flag).
- **Evidence Confidence:** High (all 3 slides shown in both themes).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-003` — Auth Entry ("Let's you in")
- **Reference Image:** `2.png R1C5` (Light), `5.png R1C5` (Dark) — 2 frames.
- **UI Components:** Top-left back arrow; `"WELCOME"` cat/character illustration; `"Let's you in"` heading; 3 full-width outlined social buttons (`Continue with Facebook`, `Continue with Google`, `Continue with Apple`); `"or"` divider; full-width coral `Sign in with password` pill button; footer `"Don't have an account? Sign up"`.
- **Navigation Entry and Exit:** Entry: `SCR-002` or back from `SCR-004`/`SCR-005`. Exit: `Sign in with password`→`SCR-005`; `Sign up`→`SCR-004`; OAuth buttons→external provider→`SCR-011` or `SCR-009` (`UNKNOWN – NEED EVIDENCE`).
- **Observable Interactions:** Back navigation, 3 OAuth triggers, password sign-in route, sign-up route.
- **Loading, Empty, and Error States:** Loading/Error: `UNKNOWN – NEED EVIDENCE` (no OAuth failure/cancel toast shown).
- **Required Backend Operations:** Social OAuth token exchange (`Facebook`, `Google`, `Apple`) and JWT session issuance (`UNKNOWN – NEED EVIDENCE` on exact OAuth SDK/linking rules).
- **Evidence Confidence:** High visually; Medium on OAuth linking behavior.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-004` — Create Account (Sign Up)
- **Reference Image:** `2.png R2C1` (empty), `2.png R2C2` (typing w/ keyboard), `2.png R2C3` (filled); `5.png R2C1`, `5.png R2C2`, `5.png R2C3` — 6 frames (3 states × 2 themes).
- **UI Components:** Back arrow; `"Create your Account"` H1; Email input (envelope icon, `john.doe@domain.com`); Password input (lock icon, eye-slash toggle, masked dots); `Remember me` coral checkbox; `Sign up` button (muted coral when disabled/empty, bright coral when valid/filled); `"or continue with"` + 3 social icon squares (Facebook, Google, Apple); footer `"Already have an account? Sign in"`.
- **Navigation Entry and Exit:** Entry: `SCR-003` or `SCR-005` (`Sign up`). Exit: `Sign up`→`SCR-009` (Fill Your Profile) inferred (`UNKNOWN – NEED EVIDENCE` whether email verification is skipped); `Sign in`→`SCR-005`; back→`SCR-003`.
- **Observable Interactions:** Email/password text entry, keyboard focus border highlight (coral outline), password mask toggle, `Remember me` toggle, `Sign up` submit, social OAuth icons.
- **Loading, Empty, and Error States:** Empty/disabled button state visible (`2.png R2C1`, `5.png R2C1`). Loading/Validation Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `POST /auth/register` (email uniqueness check, password hashing, session/token issuance), OAuth registration.
- **Evidence Confidence:** High visually; Medium on post-signup destination.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-005` — Login to Account (Sign In)
- **Reference Image:** `2.png R2C4` (empty), `2.png R2C5` (typing w/ keyboard), `2.png R3C1` (filled); `5.png R2C4`, `5.png R2C5`, `5.png R3C1` — 6 frames (3 states × 2 themes).
- **UI Components:** Back arrow; `"Login to your Account"` H1; Email input; Password input w/ eye toggle; `Remember me` checkbox; `Sign in` pill button (muted→active coral); `"Forgot the password?"` coral text link; `"or continue with"` + 3 social icon buttons; footer `"Don't have an account? Sign up"`.
- **Navigation Entry and Exit:** Entry: `SCR-003` (`Sign in with password`), `SCR-004` (`Sign in`), or Logout (`SCR-031`). Exit: `Sign in`→`SCR-011` (Home Feed); `Forgot the password?`→`SCR-006`; `Sign up`→`SCR-004`.
- **Observable Interactions:** Email/password entry, password visibility toggle, `Remember me` toggle, `Sign in` submit, forgot-password link, social login buttons.
- **Loading, Empty, and Error States:** Empty/disabled state visible. Loading/Invalid credentials error state: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `POST /auth/login`, credential verification, access/refresh token issuance, `Remember me` persistence (`UNKNOWN – NEED EVIDENCE` on TTL).
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-006` — Forgot Password — Method Selection
- **Reference Image:** `2.png R3C2` (Light), `5.png R3C2` (Dark) — 2 frames.
- **UI Components:** Back arrow + `"Forgot Password"` header; character+shield illustration; instruction `"Select which contact details should we use to reset your password"`; 2 selectable cards (`via SMS: +6282******39` with coral selected border, `via Email: ex***le@yourdomain.com`); full-width coral `Continue` button.
- **Navigation Entry and Exit:** Entry: `SCR-005` (`Forgot the password?`). Exit: `Continue`→`SCR-007`; back→`SCR-005`.
- **Observable Interactions:** Single-select radio card switching between SMS and Email; `Continue` tap.
- **Loading, Empty, and Error States:** Loading/Error (missing phone/email or rate limit): `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `POST /auth/password-reset/request` (masked contact lookup & 4-digit OTP dispatch via SMS/Email — provider `UNKNOWN – NEED EVIDENCE`).
- **Evidence Confidence:** High visually; Medium on how account identity is provided prior to `SCR-006` (`UNKNOWN – NEED EVIDENCE`).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-007` — Forgot Password — OTP Verification
- **Reference Image:** `2.png R3C3` (typing w/ keypad), `2.png R3C4` (filled); `5.png R3C3`, `5.png R3C4` — 4 frames (2 states × 2 themes).
- **UI Components:** Back arrow + `"Forgot Password"` header; `"Code has been sent to +6282******39"`; 4 individual square OTP digit boxes (active box has coral border); `"Resend code in 55 s"` countdown text; custom numeric keypad (`0–9`, `*`, backspace) during entry; `Verify` coral pill button when 4 digits filled.
- **Navigation Entry and Exit:** Entry: `SCR-006`. Exit: `Verify`→`SCR-008`; back→`SCR-006`.
- **Observable Interactions:** 4-digit OTP numeric entry, box auto-advance, backspace, countdown timer & resend tap (`UNKNOWN – NEED EVIDENCE` on timer duration/resend behavior), `Verify` submit.
- **Loading, Empty, and Error States:** Loading/Invalid/Expired OTP error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `POST /auth/password-reset/verify-otp`, `POST /auth/password-reset/resend-otp`.
- **Evidence Confidence:** High visually; Medium on OTP TTL/max retries.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-008` — Create New Password
- **Reference Image:** `2.png R3C5` (empty), `2.png R4C1` (filled); `5.png R3C5`, `5.png R4C1` — 4 frames (2 states × 2 themes).
- **UI Components:** Back arrow + `"Create New Password"` header; smartphone+checkmark illustration; `"Create Your New Password"` label; 2 password inputs (New Password & Confirm Password, lock + eye-slash icons); `Remember me` checkbox; `Continue` pill button.
- **Navigation Entry and Exit:** Entry: `SCR-007`. Exit: `Continue`→opens `MOD-001` over `SCR-008`; back→`SCR-007`.
- **Observable Interactions:** Dual password entry, mask toggles, `Remember me` toggle, `Continue` submit.
- **Loading, Empty, and Error States:** Empty state shown. Mismatch/weak-password error & loading states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `POST /auth/password-reset/confirm` (password policy check, hash update, token rotation).
- **Evidence Confidence:** High visually; Medium on password complexity rules.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-009` — Fill Your Profile
- **Reference Image:** `2.png R4C3` (empty), `2.png R4C4` (filled); `5.png R4C3`, `5.png R4C4` — 4 frames (2 states × 2 themes).
- **UI Components:** Back arrow + `"Fill Your Profile"` header; circular avatar placeholder/photo with coral edit-pencil badge; 6 form fields: `Full Name`, `Username`, `Date of Birth` (calendar icon), `Email` (envelope icon), `Phone Number` (country flag dropdown + dial code + number), `Occupation`; bottom coral `Continue` pill button.
- **Navigation Entry and Exit:** Entry: `SCR-004` (or OAuth first login — `UNKNOWN – NEED EVIDENCE`). Exit: `Continue`→`SCR-010` (Follow Someone); avatar edit badge→image picker/crop (`UNKNOWN – NEED EVIDENCE`).
- **Observable Interactions:** Avatar pick, text fields, date picker (`12/27/1995`), country code picker (`US +1`), `Continue` submit.
- **Loading, Empty, and Error States:** Empty & filled states shown. Loading/Username-taken/validation error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `PATCH /users/me/profile` (or onboarding completion), S3 presigned avatar upload + username uniqueness validation.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-010` — Follow Someone (Onboarding Suggestions)
- **Reference Image:** `2.png R4C5` (Light), `5.png R4C5` (Dark) — 2 frames.
- **UI Components:** Back arrow + `"Follow Someone"` header; subtitle `"Follow someone you might know or you can skip them too"`; Search bar; scrollable user list (avatar, display name, occupation subtitle, `Follow` coral pill or `Following` outlined pill — e.g., `Jane Cooper`, `Wade Warren`, `Jenny Wilson`, `Kristin Watson`, `Annette Black`, `Theresa Webb`); bottom `Continue` coral pill button.
- **Navigation Entry and Exit:** Entry: `SCR-009`. Exit: `Continue`→`SCR-011` (Home Feed); user row tap→`SCR-020` (`UNKNOWN – NEED EVIDENCE`).
- **Observable Interactions:** Search filter, toggle `Follow` / `Following` per user, `Continue`.
- **Loading, Empty, and Error States:** Loading/Empty search/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /users/suggestions?q=`, `POST /users/:id/follow`, `DELETE /users/:id/follow`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-011` — Home Feed
- **Reference Image:** `2.png R5C1`, `2.png R5C2`, `2.png R5C3` (Light); `5.png R5C1`, `5.png R5C2`, `5.png R5C3` (Dark) — 6 frames (3 scroll positions × 2 themes).
- **UI Components:** Top app bar: gradient Instagram glyph + `"Instagram"` title, Heart (Activity) icon, Messenger/Inbox icon; horizontal Stories strip (`You` with `+` badge, `Julia`, `Andrew`, `Jenny` with coral ring); vertical feed cards (`anny_wilson`, `hime_tanuki`, `albert_hawkins`: avatar, username, occupation subtitle, `...` menu, square/portrait photo, action bar: Heart + count `44,389`, Comment + count `26,376`, Share paper-plane, Bookmark right-aligned); persistent 5-tab bottom navigation (`Home` active, `Search`, `+` coral circle button, `Shorts`, `Profile`).
- **Navigation Entry and Exit:** Entry: `SCR-001`, `SCR-005`, `MOD-001`, `SCR-010`, or bottom nav `Home`. Exit: Heart icon→`SCR-014`; Inbox icon→`SCR-015`; `You` `+` story→`UNKNOWN – NEED EVIDENCE`; other story ring→`SCR-012`; comment icon→`SCR-013`; `...` post menu→`UNKNOWN – NEED EVIDENCE`; share icon→`UNKNOWN – NEED EVIDENCE`; author header→`SCR-020`; bottom tabs→`SCR-021`, `MOD-005`, `SCR-027`, `SCR-029`.
- **Observable Interactions:** Vertical feed scroll, horizontal stories scroll, like toggle, bookmark toggle, comment open, story open, tab navigation.
- **Loading, Empty, and Error States:** Loading/Empty feed (0 following)/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /feed/home` (paginated), `GET /stories/tray`, `POST/DELETE /posts/:id/like`, `POST/DELETE /posts/:id/bookmark`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-012` — Story Viewer
- **Reference Image:** `2.png R5C4` (Light), `5.png R5C4` (Dark) — 2 frames.
- **UI Components:** Full-bleed background photo/media; top multi-segment story progress bar (1st segment white active); creator avatar, `"Sarah Wilona"`, `"5 mins ago"`, right `...` menu; bottom translucent dark bar with `"Send Message"` input pill, Heart icon, Share paper-plane icon.
- **Navigation Entry and Exit:** Entry: Tap story ring on `SCR-011` (or profile highlights — `UNKNOWN – NEED EVIDENCE`). Exit: Auto-advance/dismiss→`SCR-011`; `...` menu→`UNKNOWN – NEED EVIDENCE`; Send Message→DM thread `SCR-017` (`UNKNOWN – NEED EVIDENCE`).
- **Observable Interactions:** View story, send message reply, quick heart reaction, share story, `...` options (`UNKNOWN – NEED EVIDENCE` on tap-left/right/long-press pause).
- **Loading, Empty, and Error States:** Loading/Expired/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /stories/:userId`, `POST /stories/:id/view`, `POST /stories/:id/react`, `POST /messages` (story reply).
- **Evidence Confidence:** High visually; Medium on gesture navigation & `...` menu contents.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-013` — Post Comments
- **Reference Image:** `2.png R5C5` (default), `3.png R1C1` (typing `"So adorable!"` w/ keyboard) — 2 frames (**Light Mode ONLY; Dark Mode missing**).
- **UI Components:** Back arrow + `"Comments"` header + Share paper-plane icon; original post caption block (`anny_wilson`, `Marketing Coordinator`, Lorem ipsum + `#hashtags`, `"6 hours ago"`, Heart `44,389`, Comment `26,376`); threaded comments list (`sarah_brisson` w/ `678` likes + `Reply` + `"6 hours ago"`, `andrew_nguyen` w/ `492` likes + `Reply`, heart toggle on right); pinned bottom input bar (user avatar + `"Your comment..."` / `"So adorable!"` + coral `Post` button).
- **Navigation Entry and Exit:** Entry: Comment icon on `SCR-011`. Exit: Back→`SCR-011`; Share icon→`UNKNOWN – NEED EVIDENCE`; commenter avatar/name→`SCR-020` (`UNKNOWN – NEED EVIDENCE`).
- **Observable Interactions:** Scroll comments, like comment, tap `Reply`, type comment text, submit `Post`, keyboard open/close.
- **Loading, Empty, and Error States:** Loading/Empty/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /posts/:id/comments`, `POST /posts/:id/comments` (with optional `parentCommentId`), `POST/DELETE /comments/:id/like`.
- **Evidence Confidence:** Medium-High (Light mode clear; Dark mode absent).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-014` — Activity / Notifications
- **Reference Image:** `3.png R1C2` (Light), `6.png R1C3` (Dark) — 2 frames.
- **UI Components:** Back arrow + `"Activity"` header; date-grouped sections (`Today`, `Yesterday`, `December 22, 2024`); notification rows: avatar, username + action text (`"Started following you. 4h"`, `"Mentioned you in a comment. 8h"`), right trailing widget (`Follow` coral pill, `Following` outlined pill, or square post thumbnail).
- **Navigation Entry and Exit:** Entry: Top-right Heart icon on `SCR-011`. Exit: Back→`SCR-011`; user tap→`SCR-020`; post thumbnail tap→`UNKNOWN – NEED EVIDENCE` (no Single Post Detail screen exists).
- **Observable Interactions:** Scroll activity feed, inline `Follow`/`Following` toggle, tap notification item.
- **Loading, Empty, and Error States:** Loading/Empty/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /notifications` (grouped/paginated), `POST /notifications/read`, `POST/DELETE /users/:id/follow`.
- **Evidence Confidence:** High visually; Medium on post-tap target.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-015` — Direct Messages Inbox
- **Reference Image:** `3.png R1C3` (Light), `6.png R1C1` (Dark) — 2 frames.
- **UI Components:** Back arrow + `"Inbox"` header + `+` (New Message) + Video Call icon + `...` menu; Search input; `"Recently"` horizontal active-user avatar strip (`Julia`, `Jenny`, `Andrew`, `Sarah`); `"Messages"` section header + `"Requests"` coral/pink right link; thread list (`Annette Black`, `Wade Warren`, `Jenny Wilson`, `Theresa Webb`, `Brooklyn Simmons`, `Robert Fox`) showing avatar, name, snippet, timestamp, and coral unread count badge (`2`, `1`) or online dot.
- **Navigation Entry and Exit:** Entry: Top-right Inbox icon on `SCR-011`. Exit: Back→`SCR-011`; `Requests`→`SCR-016`; thread tap→`SCR-017`; `+` or Video icon or `...`→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Search conversations, scroll `Recently`, open `Requests`, open chat thread.
- **Loading, Empty, and Error States:** Loading/Empty inbox/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /conversations`, `GET /conversations/recent-users`, `GET /conversations/requests-count`.
- **Evidence Confidence:** High visually; Medium on header `+`/video/`...` actions.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-016` — Message Requests
- **Reference Image:** `6.png R1C2` (**Dark Mode ONLY; Light Mode missing**) — 1 frame.
- **UI Components:** Back arrow + `"Message Requests"` header; scrollable list of non-mutual sender threads (`Kathryn Murphy`, `Cody Fisher`, `Jane Cooper`, `Leslie Alexander`, `Albert Flores`, `Eleanor Pena`, `Arlene McCoy`, `Courtney Henry`, `Savannah Nguyen`, `Dianne Russell`) with avatar, name, preview text, timestamp/date.
- **Navigation Entry and Exit:** Entry: `Requests` link on `SCR-015`. Exit: Back→`SCR-015`; request tap→`SCR-017` or accept/decline preview (`UNKNOWN – NEED EVIDENCE`).
- **Observable Interactions:** Scroll list, tap request thread.
- **Loading, Empty, and Error States:** Loading/Empty/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /conversations/requests`, accept/decline/delete request endpoints (`UNKNOWN – NEED EVIDENCE`).
- **Evidence Confidence:** Medium (Dark mode only; accept/decline UI unshown).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-017` — Direct Message Chat Thread
- **Reference Image:** `3.png R1C4` (incoming shared post), `3.png R1C5` (sent reply); `6.png R1C4` (Dark sent reply) — 3 frames.
- **UI Components:** Back arrow + `"Annette Black"` header + Voice Call (phone), Video Call (camera), `...` icons; date divider (`"Today"`); incoming shared-post bubble (`anny_wilson` header + portrait image); gray/dark-gray incoming text bubble (`"She is adorable! Don't you want to meet her??"` + `"10:00"`); coral outgoing text bubble (`"Please, don't make me do it. I'm sure you know my character"` + `"10:01"`); bottom bar with `"Type message..."` input, emoji/mic/attachment icons (`UNKNOWN – NEED EVIDENCE` on exact left/right icons inside pill), and coral circular Send button.
- **Navigation Entry and Exit:** Entry: `SCR-015`, `SCR-016`, or `Message` button on `SCR-020`. Exit: Back→`SCR-015`; Phone icon→`SCR-018`; Video icon→`SCR-019`; `...`→`UNKNOWN – NEED EVIDENCE`; shared post tap→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Scroll messages, type & send text message, trigger voice/video call.
- **Loading, Empty, and Error States:** Loading/Empty thread/Failed-send retry states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /conversations/:id/messages`, `POST /conversations/:id/messages`, realtime message push (WebSocket/Redis), read receipts.
- **Evidence Confidence:** High visually; Medium on media/voice attachment icons & shared-post target.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-018` — Voice Call
- **Reference Image:** `3.png R2C1` (Light), `6.png R1C5` (Dark) — 2 frames.
- **UI Components:** Top-left back arrow; centered large circular avatar (`Annette Black`); name heading; call duration `"04:26 minutes"`; bottom 3 circular action buttons: Coral/Red Hang-up (`X`), Amber/Yellow Video toggle (camera icon), Blue Speaker toggle (volume icon).
- **Navigation Entry and Exit:** Entry: Phone icon on `SCR-017` (or incoming call — `UNKNOWN – NEED EVIDENCE`). Exit: Back or Hang-up→`SCR-017`; Video toggle→`SCR-019`.
- **Observable Interactions:** End call, switch to video call, toggle speakerphone (`UNKNOWN – NEED EVIDENCE` on mic mute control—not visibly separate).
- **Loading, Empty, and Error States:** Ringing/Connecting/Reconnecting/Ended/Permission-denied states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** Real-time audio signaling & WebRTC/media transport (**GAP P0-4: Not specified in NestJS/Postgres/Redis/S3 stack**).
- **Evidence Confidence:** Low-Medium (only active 04:26 UI shown; media stack unspecified).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-019` — Video Call
- **Reference Image:** `3.png R2C2` (Light), `6.png R2C1` (Dark) — 2 frames.
- **UI Components:** Full-screen remote video feed; top-left back arrow; bottom-right rounded rectangular local self-view PiP card; bottom 3 circular buttons: Coral/Red Hang-up (`X`), Amber/Yellow Camera toggle, Blue Speaker toggle.
- **Navigation Entry and Exit:** Entry: Video icon on `SCR-017` or Video toggle on `SCR-018`. Exit: Hang-up/Back→`SCR-017`; Camera off→`SCR-018` (`UNKNOWN – NEED EVIDENCE`).
- **Observable Interactions:** End call, toggle video, toggle speaker (`UNKNOWN – NEED EVIDENCE` on camera flip / PiP drag).
- **Loading, Empty, and Error States:** Ringing/Connecting/Camera-off/Permission-denied states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** Real-time audio/video WebRTC SFU/TURN signaling (**GAP P0-4**).
- **Evidence Confidence:** Low-Medium (visual layout clear; media transport & ringing states missing).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-020` — Other User Profile (`julia_adaline`)
- **Reference Image:** `3.png R2C3` (top), `3.png R2C4` (`Feeds`), `3.png R2C5` (`Shorts`), `3.png R3C1` (`Tag`); `6.png R2C2`, `6.png R2C3`, `6.png R2C4`, `6.png R2C5` — 8 frames (4 states × 2 themes).
- **UI Components:** Back arrow + `julia_adaline` header + bell/notification icon + `...` menu; centered circular avatar, `"Julia Adaline"`, `"Photographer"`, Lorem ipsum bio, `www.yourdomain.com` blue link; 3-col stats (`267 Posts`, `24,278 Followers`, `237 Following`); `Follow` coral pill + `Message` pale-coral pill; horizontal Story Highlights (`Hangout`, `New Year`, `Friends`, `Beach`, ...); sticky sub-tabs (`Feeds`, `Shorts` w/ play badges, `Tag`) + 3-column media grid.
- **Navigation Entry and Exit:** Entry: User row/avatar from `SCR-011`, `SCR-013`, `SCR-014`, `SCR-022`, `SCR-023`, `SCR-027`. Exit: `...`→`MOD-002`; `Message`→`SCR-017`; `Shorts` tile→`SCR-027`; `Feeds`/`Tag` tile, `Followers`/`Following`, `Highlight`, Bell icon→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Follow/Unfollow, open Message, switch `Feeds`/`Shorts`/`Tag` tabs, scroll grids, open `MOD-002`, tap website URL.
- **Loading, Empty, and Error States:** Loading/Empty grids/Private-account/Blocked-user states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /users/:username`, `GET /users/:id/posts`, `GET /users/:id/shorts`, `GET /users/:id/tagged`, `POST/DELETE /users/:id/follow`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-021` — Search / Explore Grid
- **Reference Image:** `3.png R3C3` (Light), `6.png R3C2` (Dark) — 2 frames.
- **UI Components:** Top `"Search"` input bar; horizontal filter chips (`Trending` active coral, `Discover`, `Posts`, `Shorts`); 3-column asymmetric/masonry-style media grid (mix of photos and video tiles with play icons); persistent 5-tab bottom nav (`Search` active).
- **Navigation Entry and Exit:** Entry: Bottom nav `Search` tab. Exit: Tap search input→`SCR-022`; tap Shorts tile→`SCR-027`; tap Photo tile→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Switch filter chips, tap search bar, scroll explore grid.
- **Loading, Empty, and Error States:** Loading/Empty/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /explore?category=trending|discover|posts|shorts`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-022` — Search — Active Input & Recent Searches
- **Reference Image:** `3.png R3C4` (Light), `6.png R3C3` (Dark) — 2 frames.
- **UI Components:** Focused search bar (coral border, query `"angelina"` with cursor, clear/search icon); `"Recent"` header + `"See All"` coral/blue link; mixed recent entity rows (`julia_adaline` account, `Los Angeles` place pin, `sarah_wilona` account, `#beautifulgirl` hashtag `447M posts`, `Angelina` audio/search `12M founds` [sic]) each with trailing `X` dismiss button; QWERTY keyboard open.
- **Navigation Entry and Exit:** Entry: Tap Search bar on `SCR-021`. Exit: Submit search→`SCR-023`; tap account row→`SCR-020`; tap place→`SCR-026`; tap hashtag→`SCR-025`; tap audio→`SCR-024`; `See All`→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Type query, clear individual recent search (`X`), tap recent item, submit keyboard search.
- **Loading, Empty, and Error States:** Empty recent history / Live autocomplete error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /search/recent`, `DELETE /search/recent/:id`, `GET /search/suggestions?q=`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-023` — Search Results (Tabbed)
- **Reference Image:** `3.png R3C5` (Accounts), `3.png R4C1` (Audio), `3.png R4C2` (Tags), `3.png R4C3` (Places); `6.png R3C4`, `6.png R3C5`, `6.png R4C1`, `6.png R4C2` — 8 frames (4 tabs × 2 themes).
- **UI Components:** Search bar (`angelina`); 4-icon tab bar (Person = Accounts, Mic/Music = Audio, `#` = Tags, Pin = Places) with coral active underline; persistent 5-tab bottom bar (`Search` active):
  - **Accounts tab:** Avatar, username, occupation, `Follow`/`Following` button.
  - **Audio tab:** Square cover art, track title (`Angelina`), artist (`Lizzy McAlpine`, `Louis Prima`, etc.).
  - **Tags tab:** Coral `#` circle badge, `#angelinajolie` etc., post count (`352M posts`).
  - **Places tab:** Coral location-pin circle badge, place name (`Angelina, Santa Carina` [sic]), address subtitle.
- **Navigation Entry and Exit:** Entry: Submit search on `SCR-022`. Exit: Account→`SCR-020`; Audio→`SCR-024`; Tag→`SCR-025`; Place→`SCR-026`.
- **Observable Interactions:** Switch 4 result tabs, edit query, `Follow`/`Following` on Accounts tab, tap result row.
- **Loading, Empty, and Error States:** Loading/No-results/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /search?q=&type=accounts|audio|tags|places`, `POST /search/recent`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-024` — Audio Detail
- **Reference Image:** `3.png R4C4` (Light), `6.png R4C3` (Dark) — 2 frames.
- **UI Components:** Back arrow + `"Audio"` header + Share + `...`; audio square thumbnail, `"Angelina"`, `"lizzymcalpine"` + blue verified badge, `"1,267 shorts"`; full-width coral `Save Audio` button; Play/Pause circle button + horizontal audio scrubber + `"01:37"` duration; 3-column Shorts grid with play icons.
- **Navigation Entry and Exit:** Entry: Audio tab on `SCR-023`, or audio ticker on `SCR-027`. Exit: Back→previous; Shorts tile→`SCR-027`; creator link→`SCR-020`; Share/`...`→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Play/pause/scrub audio preview, `Save Audio` toggle, tap Shorts grid item.
- **Loading, Empty, and Error States:** Audio buffering/Empty/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /audio/:id`, `GET /audio/:id/shorts`, `POST/DELETE /audio/:id/save`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-025` — Hashtag Detail
- **Reference Image:** `3.png R4C5` (Light), `6.png R4C4` (Dark) — 2 frames.
- **UI Components:** Back arrow + `"#angelina"` header; centered circular tag thumbnail, `"217M posts"`, full-width coral `Follow` button; sub-tabs (`Top`, `Recent`, `Shorts`); 3-column media grid.
- **Navigation Entry and Exit:** Entry: Tags tab on `SCR-023` or clickable `#tag` (`UNKNOWN – NEED EVIDENCE`). Exit: Back→previous; `Shorts` tile→`SCR-027`; photo tile→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** `Follow`/`Following` hashtag toggle, switch `Top`/`Recent`/`Shorts` sub-tabs, scroll media grid.
- **Loading, Empty, and Error States:** Loading/Empty/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /hashtags/:tag`, `GET /hashtags/:tag/media?sort=top|recent|shorts`, `POST/DELETE /hashtags/:tag/follow`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-026` — Location Detail
- **Reference Image:** `3.png R5C1` (Light), `6.png R4C5` (Dark) — 2 frames.
- **UI Components:** Back arrow + `"Location"` header; coral pin badge + `"Angelina, Santa Catarina"` + `"City"` + `"1,337 posts"`; full-width coral `More Information` button; rounded rectangular map preview with coral pin (Light map in `3.png`, Dark map in `6.png`); sub-tabs (`Top`, `Recent`, `Shorts`); 3-column media grid.
- **Navigation Entry and Exit:** Entry: Places tab on `SCR-023`. Exit: Back→previous; `More Information`→`UNKNOWN – NEED EVIDENCE`; `Shorts` tile→`SCR-027`; photo tile→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Tap `More Information`, switch `Top`/`Recent`/`Shorts` sub-tabs, scroll media grid (`UNKNOWN – NEED EVIDENCE` on map pan/zoom).
- **Loading, Empty, and Error States:** Map/Grid loading/Empty/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /locations/:id`, `GET /locations/:id/media?sort=top|recent|shorts`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-027` — Shorts Vertical Video Player
- **Reference Image:** `3.png R5C2` (Light), `6.png R5C1` (Dark) — 2 frames.
- **UI Components:** Full-screen dark vertical video player (both themes use dark overlay UI) with center play/pause icon; top-left `"Shorts"` title + top-right camera icon; right engagement rail (Heart `12,267`, Comment `9,287`, Share paper-plane, `...`, spinning square audio art); bottom-left creator avatar + `"jenny_wirosa"` + `"Videographer"` + `Follow` coral pill, 2-line caption, audio ticker (`"Favorite Girl by Justin Bieber"`); persistent dark 5-tab bottom bar (`Shorts` active).
- **Navigation Entry and Exit:** Entry: Bottom nav `Shorts` tab, or Shorts tile on `SCR-020`/`SCR-021`/`SCR-024`/`SCR-025`/`SCR-026`. Exit: Comment icon→`MOD-003`; `...` icon→`MOD-004`; Audio disc/ticker→`SCR-024`; Creator→`SCR-020`; Top-right camera icon→`SCR-028` or unshown camera (`UNKNOWN – NEED EVIDENCE`).
- **Observable Interactions:** Vertical swipe feed, tap play/pause, like, open comments, follow creator, open options sheet, open audio detail.
- **Loading, Empty, and Error States:** Buffering/Empty/Playback-error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /shorts/feed`, `POST/DELETE /shorts/:id/like`, `POST /shorts/:id/view`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-028` — Share to Shorts (Composer)
- **Reference Image:** `4.png R1C1` (Light), `7.png R1C1` (Dark) — 2 frames.
- **UI Components:** Back arrow + `"Share to Shorts"` header; video cover thumbnail with `"Cover"` overlay pill + multi-line caption/hashtags text box (`#man #guy ...`); `"Also Share to Feed"` row with coral switch ON; 5 chevron navigation rows (`Crop Profile Image` [sic — likely thumbnail/cover crop], `Tag People`, `Rename Audio`, `Add Location`, `Advanced Settings`); bottom full-width coral `Share` button + pale-coral/dark `Save Draft` button.
- **Navigation Entry and Exit:** Entry: Likely from `Shorts` capture/editor (`UNKNOWN – NEED EVIDENCE` — capture/editor screens missing). Exit: `Share`→`SCR-027` or `SCR-029` (`UNKNOWN – NEED EVIDENCE`); `Save Draft`→`UNKNOWN – NEED EVIDENCE`; all 5 sub-rows→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Edit caption/hashtags, toggle `Also Share to Feed`, tap `Share` or `Save Draft`, tap sub-option rows.
- **Loading, Empty, and Error States:** Upload progress / Validation / Failure states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** S3 multipart/presigned video + cover upload, BullMQ transcoding job, `POST /shorts` (and optional dual feed post), `POST /shorts/drafts`.
- **Evidence Confidence:** Medium (composer UI clear; entry flow and all 5 sub-screens missing).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-029` — Own Profile (`john_doe`)
- **Reference Image:** `4.png R1C2` (Light), `7.png R1C2` (Dark) — 2 frames.
- **UI Components:** Top header: Instagram icon + `"john_doe v"` account switcher dropdown + `+` (create), Edit pencil, `...` menu icons; circular avatar w/ coral edit badge; `"John Doe"`, `"UI/UX Designer"`, Lorem ipsum bio, `www.yourdomain.com`; stats (`356 Posts`, `46,379 Followers`, `318 Following`); Story Highlights strip (`Add` `+` circle, `Hangout`, `Night`, `Friends`, ...); `Feeds` / `Shorts` / `Tag` tabs + 3-column media grid; persistent 5-tab bottom bar (`Profile` active).
- **Navigation Entry and Exit:** Entry: Bottom nav `Profile` tab. Exit: `john_doe v`→`MOD-006`; Edit pencil icon→`SCR-030`; `...` icon→`MOD-007`; `+` icon→`MOD-005` (`UNKNOWN – NEED EVIDENCE`); Avatar edit / `Add` highlight / Highlights / Stats / Grid tiles→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Open account switcher, open edit profile, open profile menu, switch `Feeds`/`Shorts`/`Tag` tabs, scroll grid.
- **Loading, Empty, and Error States:** Loading/Empty grid/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /users/me`, `GET /users/me/posts`, `GET /users/me/shorts`, `GET /users/me/tagged`, `GET /users/me/highlights`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-030` — Edit Profile
- **Reference Image:** `4.png R1C4` (Light), `7.png R1C4` (Dark) — 2 frames.
- **UI Components:** Back arrow + `"Edit Profile"` header; 8 form inputs (`John Doe`, `john_doe`, `UI/UX Designer`, `12/27/1995`, `john_doe@yourdomain.com`, country flag + `+1 111 467 378 399`, `Male` dropdown, `Website` placeholder); blue `"Switch to Professional Account"` link; bottom full-width coral `Update` button.
- **Navigation Entry and Exit:** Entry: Edit pencil icon on `SCR-029`. Exit: `Update`→`SCR-029`; Back→`SCR-029`; `Switch to Professional Account`→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Edit text/date/phone/gender fields, tap `Update`.
- **Loading, Empty, and Error States:** Saving/Validation error (username conflict, invalid email) states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `PATCH /users/me` (profile & username validation).
- **Evidence Confidence:** High visually; Medium on Professional Account switch behavior.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-031` — Settings
- **Reference Image:** `4.png R2C1` (Light), `7.png R2C1` (Dark) — 2 frames.
- **UI Components:** Back arrow + `"Settings"` header; 8 icon+label rows (`Follow and Invite Friends`, `Notifications`, `Privacy`, `Security`, `Ads`, `Account`, `Help`, `About`); `"Dark Theme"` row with toggle switch (OFF in `4.png`, ON in `7.png`); 3 bottom blue action links (`Add or Switch Account`, `Logout john_doe`, `Logout All Accounts`).
- **Navigation Entry and Exit:** Entry: `Settings` item in `MOD-007`. Exit: Back→`SCR-029`; `Dark Theme` toggle→switches Light/Dark app-wide; `Add or Switch Account`→`MOD-006` (`UNKNOWN – NEED EVIDENCE`); all 8 settings sub-pages & logout dialogs→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Toggle `Dark Theme`, tap settings rows, trigger logout.
- **Loading, Empty, and Error States:** Logout loading / Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `PATCH /users/me/preferences` (theme sync if persisted server-side), `POST /auth/logout`, `POST /auth/logout-all`.
- **Evidence Confidence:** Medium (main Settings menu verified; all 8 sub-screens missing).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-032` — Post Archive
- **Reference Image:** `4.png R2C2` (**Light Mode ONLY; Dark Mode missing**) — 1 frame.
- **UI Components:** Back arrow + `"Post Archive v"` dropdown header + top-right `...` icon; 3-column media grid of archived posts.
- **Navigation Entry and Exit:** Entry: `Archive` in `MOD-007` (or `Archived` in `SCR-033`). Exit: Back→`SCR-029`; `Post Archive v` dropdown / `...` / tile unarchive→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Scroll archived posts, tap dropdown (`Post Archive` vs. Story Archive? `UNKNOWN – NEED EVIDENCE`), tap `...`.
- **Loading, Empty, and Error States:** Loading/Empty/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /posts/archived`, `POST /posts/:id/unarchive`.
- **Evidence Confidence:** Medium (Light mode only; dropdown & item actions unshown).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-033` — Your Activity
- **Reference Image:** `7.png R2C2` (**Dark Mode ONLY; Light Mode missing**) — 1 frame.
- **UI Components:** Back arrow + `"Your Activity"` header; 9 rows with coral-circle icons and right chevrons: `Time Spent`, `Photos and Videos`, `Interactions`, `Account History`, `Recent Search`, `Link You've Visited`, `Archived`, `Recently Deleted`, `Download Your Information`.
- **Navigation Entry and Exit:** Entry: `Your Activity` in `MOD-007`. Exit: `Archived`→`SCR-032`; all other 8 sub-rows→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Tap activity category rows.
- **Loading, Empty, and Error States:** N/A for static hub menu.
- **Required Backend Operations:** Each of the 8 unscreened sub-views requires backend endpoints (`UNKNOWN – NEED EVIDENCE` on exact scope).
- **Evidence Confidence:** Medium (menu verified in Dark mode only; 8/9 child screens missing).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-034` — QR Code
- **Reference Image:** `4.png R2C3` (Light), `7.png R2C3` (Dark) — 2 frames (identical coral-gradient full-screen design in both themes).
- **UI Components:** Full-bleed coral/pink gradient background; white back arrow + `"QR Code"` header + top-right share icon; white rounded square containing black QR matrix; `"@john_doe"` handle; bottom white pill button `"Scan QR Code"` with coral scanner icon.
- **Navigation Entry and Exit:** Entry: `QR Code` in `MOD-007`. Exit: Back→`SCR-029`; Share→OS share sheet; `Scan QR Code`→`UNKNOWN – NEED EVIDENCE` (no scanner screen).
- **Observable Interactions:** Share profile QR, tap `Scan QR Code`.
- **Loading, Empty, and Error States:** Camera permission / Invalid QR scan error: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** Deep-link profile URL generation (`https://.../u/john_doe` or user ID payload).
- **Evidence Confidence:** High visually; Medium on QR scanner screen.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-035` — Close Friends
- **Reference Image:** `4.png R2C4` (Light), `7.png R2C5` (Dark — note R2C4/R2C5 swapped vs. `4.png`) — 2 frames.
- **UI Components:** Back arrow + `"Close Friends"` header; Search bar; `"3 Persons"` + `"Clear All"` blue link; selected user rows (`anita_webb`, `julia_wilson`, `natasha_wilona`) with checked coral checkboxes; `"Suggested"` + `"See All"` blue link; suggested rows (`sarah_hawky`, `steven_patrick`, `andrew_nguyen`) with unchecked coral outlines; bottom full-width coral `Done` button.
- **Navigation Entry and Exit:** Entry: `Close Friends` in `MOD-007`. Exit: `Done`/Back→`SCR-029`; `See All`→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Search users, toggle checkboxes, tap `Clear All`, tap `Done`.
- **Loading, Empty, and Error States:** Loading/Empty/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /users/me/close-friends`, `PUT /users/me/close-friends`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `SCR-036` — Favorites
- **Reference Image:** `4.png R2C5` (Light), `7.png R2C4` (Dark — swapped positions vs. `4.png`) — 2 frames.
- **UI Components:** Back arrow + `"Favorites"` header; Search bar; `"2 Accounts"` + `"Remove All"` blue link; selected rows (`jenny_wirosa`, `guy_hawkins`) with pale-coral/outlined `Remove` pills; `"Suggested"` + `"See All"` blue link; suggested rows (`angelina_cooper`, `annette_black`, `luke_andrew`, `theresa_lane`) with solid coral `Add` pills; bottom full-width coral `Confirm Favorites` button.
- **Navigation Entry and Exit:** Entry: `Favorites` in `MOD-007`. Exit: `Confirm Favorites`/Back→`SCR-029`; `See All`→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Search users, tap `Add`/`Remove`, tap `Remove All`, tap `Confirm Favorites`.
- **Loading, Empty, and Error States:** Loading/Empty/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /users/me/favorites`, `PUT /users/me/favorites`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

---

## 3. Modals, Bottom Sheets & Popover Overlays (`MOD-001`–`MOD-007`)

### `MOD-001` — Congratulations Dialog Modal
- **Reference Image:** `2.png R4C2` (Light), `5.png R4C2` (Dark) — 2 frames (rendered over `SCR-008`).
- **UI Components:** Dimmed backdrop; centered rounded card; coral badge w/ checkmark + confetti dots; `"Congratulations!"` coral heading; `"Your account is ready to use"` text; full-width coral `"Go to Homepage"` pill button.
- **Navigation Entry and Exit:** Entry: `Continue` on `SCR-008` (after password reset). Exit: `Go to Homepage`→`SCR-011` (or `SCR-005` if re-auth required — `UNKNOWN – NEED EVIDENCE`).
- **Observable Interactions:** Tap `Go to Homepage`.
- **Loading, Empty, and Error States:** None.
- **Required Backend Operations:** None (post-confirm dialog).
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `MOD-002` — Other User Profile More Options Sheet
- **Reference Image:** `3.png R3C2` (Light), `6.png R3C1` (Dark) — 2 frames (rendered over `SCR-020`).
- **UI Components:** Dimmed backdrop + bottom sheet with top grabber; 7 icon+label rows: `Report...` (coral/red alert icon + text), `Block`, `About this Account`, `Restrict`, `Hide Your Story`, `Copy Profile URL`, `Share this Profile`.
- **Navigation Entry and Exit:** Entry: `...` menu on `SCR-020`. Exit: `Copy Profile URL`→clipboard toast; `Share this Profile`→OS share sheet; `Report...`/`Block`/`About this Account`/`Restrict`/`Hide Your Story`→`UNKNOWN – NEED EVIDENCE` (no confirmation dialogs or detail views shown).
- **Observable Interactions:** Swipe/tap backdrop dismiss, tap any of 7 options.
- **Loading, Empty, and Error States:** Action confirmation/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `POST /reports`, `POST /users/:id/block`, `POST /users/:id/restrict`, `POST /users/:id/hide-story`, `GET /users/:id/about`.
- **Evidence Confidence:** High on menu items; Low on downstream dialogs.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `MOD-003` — Shorts Comments Bottom Sheet
- **Reference Image:** `3.png R5C3` (default), `3.png R5C4` (typing `"So adorable!"`); `6.png R5C2`, `6.png R5C3` — 4 frames (2 states × 2 themes, rendered over `SCR-027`).
- **UI Components:** Tall bottom sheet (`~80%` height) with drag handle; author header (`jenny_wirosa`, caption, hashtags, `"6 hours ago"`, `12,267` likes, `9,287` comments); comment list (`sarah_mckinsey` w/ `678` likes + `Reply`, `thomas_matulessy`); pinned bottom input (`"Your comment..."` / `"So adorable!"` + `Post`); QWERTY keyboard when focused.
- **Navigation Entry and Exit:** Entry: Comment icon on `SCR-027`. Exit: Drag down / backdrop tap→`SCR-027`; author tap→`SCR-020` (`UNKNOWN – NEED EVIDENCE`).
- **Observable Interactions:** Scroll comments, like comment, tap `Reply`, type & post comment.
- **Loading, Empty, and Error States:** Loading/Empty/Error states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `GET /shorts/:id/comments`, `POST /shorts/:id/comments`, `POST/DELETE /comments/:id/like`.
- **Evidence Confidence:** High.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `MOD-004` — Shorts More Options Bottom Sheet
- **Reference Image:** `3.png R5C5` (Light), `6.png R5C4` (Dark) — 2 frames (rendered over `SCR-027`).
- **UI Components:** Compact bottom sheet with drag handle; 6 icon+label rows: `Report...` (coral/red), `Not Interest` [sic], `Copy Link`, `Share to...`, `Save`, `Remix this Shorts`.
- **Navigation Entry and Exit:** Entry: `...` icon on `SCR-027`. Exit: Dismiss→`SCR-027`; `Report...`/`Remix this Shorts`→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Tap any of 6 actions or dismiss sheet.
- **Loading, Empty, and Error States:** Toast/Error feedback: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** `POST /reports`, `POST /shorts/:id/not-interested`, `POST/DELETE /shorts/:id/save`.
- **Evidence Confidence:** High on menu; Low on `Report...` & `Remix this Shorts`.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `MOD-005` — Create Content Action Popover
- **Reference Image:** `6.png R5C5` (**Dark Mode ONLY; Light Mode missing** — note background header displays `"TikTok"` instead of `"Instagram"`).
- **UI Components:** Dimmed overlay over Home Feed; bottom-center floating dark rounded menu card anchored above active coral `X` close circle (replaces `+` tab button); 4 icon+label rows: `Post`, `Story`, `Shorts`, `Live`.
- **Navigation Entry and Exit:** Entry: Center `+` button in 5-tab bottom bar (or `+` on `SCR-029`). Exit: `X` button→dismiss; `Post` / `Story` / `Live`→`UNKNOWN – NEED EVIDENCE` (0 capture/composer screens); `Shorts`→capture (`UNKNOWN`) or `SCR-028`.
- **Observable Interactions:** Open/close popover, tap creation mode.
- **Loading, Empty, and Error States:** Permission-denied (camera/mic) states: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** Media upload / Live stream signaling (**GAP P0-2 & P0-4**).
- **Evidence Confidence:** Medium (Dark mode popover visible; Light mode & all 4 capture targets missing).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `MOD-006` — Switch Account Bottom Sheet
- **Reference Image:** `4.png R1C3` (Light), `7.png R1C3` (Dark) — 2 frames (rendered over `SCR-029`).
- **UI Components:** Bottom sheet with grabber; 5 account rows (`john_doe` selected w/ coral radio dot, `marisa_jowll` `"123 messages and 389 more"`, `andrew_nguyen`, `julia_webb`, `sarah_wilona`) with radio circles; bottom `+ Add Account >` row.
- **Navigation Entry and Exit:** Entry: Tap `"john_doe v"` on `SCR-029` (or `Add or Switch Account` on `SCR-031`). Exit: Select account→reloads `SCR-029` for selected session; `Add Account`→`SCR-005` or `SCR-003` (`UNKNOWN – NEED EVIDENCE`).
- **Observable Interactions:** Switch active account radio selection, tap `Add Account`.
- **Loading, Empty, and Error States:** Account-switch loading / Expired secondary session error: `UNKNOWN – NEED EVIDENCE`.
- **Required Backend Operations:** Multi-account stored refresh tokens, `GET /accounts/summaries` (unread counts), `POST /auth/switch`.
- **Evidence Confidence:** High visually; Medium on multi-session token architecture.
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

### `MOD-007` — Own Profile Menu Bottom Sheet
- **Reference Image:** `4.png R1C5` (Light), `7.png R1C5` (Dark) — 2 frames (rendered over `SCR-029`).
- **UI Components:** Bottom sheet with grabber; 8 icon+label rows: `Settings`, `Archive`, `Your Activity`, `QR Code`, `Saved`, `Close Friends`, `Favorites`, `Information Center`.
- **Navigation Entry and Exit:** Entry: `...` menu on `SCR-029`. Exit: `Settings`→`SCR-031`; `Archive`→`SCR-032`; `Your Activity`→`SCR-033`; `QR Code`→`SCR-034`; `Close Friends`→`SCR-035`; `Favorites`→`SCR-036`; `Saved` & `Information Center`→`UNKNOWN – NEED EVIDENCE`.
- **Observable Interactions:** Dismiss sheet or tap any of 8 menu items.
- **Loading, Empty, and Error States:** None.
- **Required Backend Operations:** None (navigation sheet).
- **Evidence Confidence:** High (6/8 destinations verified; 2 missing).
- **Implementation Status:** `NOT STARTED — BLOCKED ON PHASE 0 GATE`

---

## 4. Referenced-but-Unseen Screens (`UNKNOWN – NEED EVIDENCE`)

The following screens/dialogs are directly referenced by visible UI controls across `2.png`–`7.png` but have **zero screenshots**:
1. **Creation Flows (`MOD-005` & `SCR-028`):** `Post` composer/picker, `Story` camera/composer, `Shorts` camera/trimmer, `Live` broadcaster & viewer rooms, `Crop Profile Image` (cover crop), `Tag People`, `Rename Audio`, `Add Location`, `Advanced Settings`, `Drafts`.
2. **Profile & Feed Detail Views:** Single Post Detail (from grid or notifications), Profile `Followers` / `Following` lists, Story Highlights viewer & `Add` highlight editor, `Switch to Professional Account` flow, `Saved` collections (`MOD-007`), `Information Center` (`MOD-007`), `Archive` dropdown variants (`Story Archive` vs `Post Archive` on `SCR-032`).
3. **Settings Sub-Screens (`SCR-031`):** `Follow and Invite Friends`, `Notifications`, `Privacy`, `Security`, `Ads`, `Account`, `Help`, `About`, plus Logout confirmation dialog.
4. **Your Activity Sub-Screens (`SCR-033`):** `Time Spent`, `Photos and Videos`, `Interactions`, `Account History`, `Recent Search`, `Link You've Visited`, `Recently Deleted`, `Download Your Information`.
5. **Moderation & Discovery Sub-Views:** `Report...` flow (`MOD-002`, `MOD-004`), `Block` confirmation, `About this Account`, `Restrict`, `Hide Your Story`, `Scan QR Code` camera (`SCR-034`), Location `More Information` (`SCR-026`), `See All` sheets (`SCR-022`, `SCR-035`, `SCR-036`), `New Message` composer (`SCR-015`), `Remix this Shorts` (`MOD-004`).
