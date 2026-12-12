# User Flows — JSM Themes Instagram Expo UI Kit

**Audit Status:** `PHASE 0 — OBSERVABLE FLOWS + VERIFIED BROKEN LINKS`  
**Convention:** Dashed nodes (`UNKNOWN_*`) denote destinations referenced by visible UI controls that lack screenshot evidence.

---

## 1. Onboarding, Auth & Password Recovery Flow

```mermaid
flowchart TD
  SCR001["SCR-001: Splash / Launch"] -->|"First launch"| SCR002["SCR-002: Onboarding Carousel (3 slides)"]
  SCR001 -->|"Valid session (inferred)"| SCR011["SCR-011: Home Feed"]
  SCR002 -->|"Next x3 or Skip"| SCR003["SCR-003: Auth Entry"]
  SCR003 -->|"Sign up"| SCR004["SCR-004: Create Account"]
  SCR003 -->|"Sign in with password"| SCR005["SCR-005: Login to Account"]
  SCR003 -->|"Facebook / Google / Apple"| UNK_OAUTH["UNKNOWN: OAuth Callback"]
  SCR004 <-->|"Sign in / Sign up link"| SCR005
  SCR004 -->|"Sign up submit"| SCR009["SCR-009: Fill Your Profile"]
  SCR009 -->|"Continue"| SCR010["SCR-010: Follow Someone"]
  SCR010 -->|"Continue / Skip"| SCR011
  SCR005 -->|"Sign in submit"| SCR011
  SCR005 -->|"Forgot the password?"| SCR006["SCR-006: Forgot Password Method"]
  SCR006 -->|"Continue (SMS / Email)"| SCR007["SCR-007: OTP Verification"]
  SCR007 -->|"Verify (4 digits)"| SCR008["SCR-008: Create New Password"]
  SCR008 -->|"Continue"| MOD001["MOD-001: Congratulations Modal"]
  MOD001 -->|"Go to Homepage"| SCR011
```

---

## 2. Main Tab Shell, Home Feed, Stories & Activity

```mermaid
flowchart TD
  SCR011["SCR-011: Home Feed"] -->|"Heart icon"| SCR014["SCR-014: Activity / Notifications"]
  SCR011 -->|"Inbox icon"| SCR015["SCR-015: DM Inbox"]
  SCR011 -->|"Story ring (other user)"| SCR012["SCR-012: Story Viewer"]
  SCR011 -->|"Your story (+)"| UNK_STORY_CAP["UNKNOWN: Story Capture"]
  SCR011 -->|"Comment icon"| SCR013["SCR-013: Post Comments"]
  SCR011 -->|"Author header"| SCR020["SCR-020: Other User Profile"]
  SCR011 -->|"Post (...) / Share"| UNK_POST_MENU["UNKNOWN: Post Menu / Share"]
  SCR011 -->|"Bottom Tab: Search"| SCR021["SCR-021: Search / Explore"]
  SCR011 -->|"Bottom Tab: (+)"| MOD005["MOD-005: Create Action Popover"]
  SCR011 -->|"Bottom Tab: Shorts"| SCR027["SCR-027: Shorts Player"]
  SCR011 -->|"Bottom Tab: Profile"| SCR029["SCR-029: Own Profile"]
  SCR012 -->|"Send Message"| SCR017["SCR-017: DM Chat Thread (inferred)"]
  SCR014 -->|"User tap"| SCR020
  SCR014 -->|"Post thumbnail tap"| UNK_POST_DETAIL["UNKNOWN: Single Post Detail"]
```

---

## 3. Direct Messaging & Calling Flow

```mermaid
flowchart TD
  SCR015["SCR-015: DM Inbox"] -->|"Requests link"| SCR016["SCR-016: Message Requests"]
  SCR015 -->|"Thread tap"| SCR017["SCR-017: DM Chat Thread"]
  SCR015 -->|"(+) / Video / (...)"| UNK_DM_NEW["UNKNOWN: New Message / Inbox Menu"]
  SCR016 -->|"Request tap"| SCR017
  SCR020["SCR-020: Other User Profile"] -->|"Message button"| SCR017
  SCR017 -->|"Phone icon"| SCR018["SCR-018: Voice Call"]
  SCR017 -->|"Video icon"| SCR019["SCR-019: Video Call"]
  SCR018 <-->|"Video toggle"| SCR019
  SCR018 -->|"Hang up"| SCR017
  SCR019 -->|"Hang up"| SCR017
```

---

## 4. Search, Discovery & Shorts Flow

```mermaid
flowchart TD
  SCR021["SCR-021: Search / Explore"] -->|"Tap search input"| SCR022["SCR-022: Active Search & Recent"]
  SCR021 -->|"Shorts tile"| SCR027["SCR-027: Shorts Player"]
  SCR021 -->|"Photo tile"| UNK_POST_DETAIL["UNKNOWN: Single Post Detail"]
  SCR022 -->|"Submit query"| SCR023["SCR-023: Tabbed Search Results"]
  SCR022 -->|"See All"| UNK_RECENT_ALL["UNKNOWN: All Recent Searches"]
  SCR023 -->|"Accounts tab row"| SCR020["SCR-020: Other User Profile"]
  SCR023 -->|"Audio tab row"| SCR024["SCR-024: Audio Detail"]
  SCR023 -->|"Tags tab row"| SCR025["SCR-025: Hashtag Detail"]
  SCR023 -->|"Places tab row"| SCR026["SCR-026: Location Detail"]
  SCR024 -->|"Shorts tile"| SCR027
  SCR025 -->|"Shorts tile"| SCR027
  SCR026 -->|"Shorts tile"| SCR027
  SCR026 -->|"More Information"| UNK_LOC_INFO["UNKNOWN: Location Info"]
  SCR027 -->|"Comment icon"| MOD003["MOD-003: Shorts Comments Sheet"]
  SCR027 -->|"More (...) icon"| MOD004["MOD-004: Shorts Options Sheet"]
  SCR027 -->|"Audio disc / ticker"| SCR024
  SCR027 -->|"Creator avatar / name"| SCR020
  MOD004 -->|"Report / Remix"| UNK_SHORTS_OPT["UNKNOWN: Report / Remix Flow"]
```

---

## 5. Content Creation Flow (Incomplete / Broken Upstream)

```mermaid
flowchart TD
  MOD005["MOD-005: Create Popover"] -->|"Post"| UNK_POST_CAP["UNKNOWN: Post Picker/Editor"]
  MOD005 -->|"Story"| UNK_STORY_CAP["UNKNOWN: Story Camera/Editor"]
  MOD005 -->|"Live"| UNK_LIVE["UNKNOWN: Live Broadcast Flow"]
  MOD005 -->|"Shorts"| UNK_SHORTS_CAP["UNKNOWN: Shorts Camera/Editor"]
  UNK_SHORTS_CAP -->|"Next (missing link)"| SCR028["SCR-028: Share to Shorts"]
  SCR028 -->|"Crop / Tag / Rename / Location / Advanced"| UNK_SHORTS_SUB["UNKNOWN: 5 Composer Sub-Screens"]
  SCR028 -->|"Save Draft"| UNK_DRAFTS["UNKNOWN: Drafts List"]
  SCR028 -->|"Share"| SCR027["SCR-027: Shorts Player (inferred)"]
```

---

## 6. Own Profile, Multi-Account, Settings & Privacy Lists

```mermaid
flowchart TD
  SCR029["SCR-029: Own Profile"] -->|"Account header dropdown"| MOD006["MOD-006: Switch Account Sheet"]
  SCR029 -->|"Edit pencil"| SCR030["SCR-030: Edit Profile"]
  SCR029 -->|"Menu (...)"| MOD007["MOD-007: Profile Menu Sheet"]
  SCR029 -->|"(+) icon"| MOD005["MOD-005: Create Popover"]
  SCR030 -->|"Switch to Professional Account"| UNK_PRO["UNKNOWN: Professional Onboarding"]
  MOD006 -->|"Add Account"| SCR005["SCR-005: Login (inferred)"]
  MOD007 -->|"Settings"| SCR031["SCR-031: Settings"]
  MOD007 -->|"Archive"| SCR032["SCR-032: Post Archive"]
  MOD007 -->|"Your Activity"| SCR033["SCR-033: Your Activity"]
  MOD007 -->|"QR Code"| SCR034["SCR-034: QR Code"]
  MOD007 -->|"Close Friends"| SCR035["SCR-035: Close Friends"]
  MOD007 -->|"Favorites"| SCR036["SCR-036: Favorites"]
  MOD007 -->|"Saved / Info Center"| UNK_MENU_MISSING["UNKNOWN: Saved / Information Center"]
  SCR031 -->|"8 sub-rows / Logout confirm"| UNK_SET_SUB["UNKNOWN: Settings Sub-Screens"]
  SCR033 -->|"Archived"| SCR032
  SCR033 -->|"Other 8 rows"| UNK_ACT_SUB["UNKNOWN: Activity Sub-Screens"]
  SCR034 -->|"Scan QR Code"| UNK_QR_SCAN["UNKNOWN: QR Scanner Camera"]
```

---

## 7. Transition Gaps Summary

| Source Screen + Control | Expected Target | Evidence Status |
| :--- | :--- | :--- |
| `MOD-005` (`Post`, `Story`, `Shorts`, `Live`) | Media capture, picker, editor & live rooms | `UNKNOWN – NEED EVIDENCE` |
| `SCR-028` (`Crop Profile Image`, `Tag People`, `Rename Audio`, `Add Location`, `Advanced Settings`, `Save Draft`) | 5 sub-screens + Drafts manager | `UNKNOWN – NEED EVIDENCE` |
| `SCR-011` / `SCR-020` / `SCR-021` / `SCR-029` / `SCR-032` (Feed photo tile tap) | Single Post Detail view | `UNKNOWN – NEED EVIDENCE` |
| `SCR-020` / `SCR-029` (`Followers` / `Following` / `Highlights`) | Follow lists & Highlight viewer/creator | `UNKNOWN – NEED EVIDENCE` |
| `SCR-031` (`8` Settings sub-rows + `Logout` dialogs) | Child Settings screens & confirmation | `UNKNOWN – NEED EVIDENCE` |
| `SCR-033` (`8` non-Archive Activity rows) | Activity detail screens & data export | `UNKNOWN – NEED EVIDENCE` |
| `MOD-002` & `MOD-004` (`Report...`, `Block`, `About`, `Restrict`, `Hide Story`, `Remix`) | Moderation/Report dialogs & Remix editor | `UNKNOWN – NEED EVIDENCE` |
| `SCR-034` (`Scan QR Code`) | Camera QR scanner | `UNKNOWN – NEED EVIDENCE` |
