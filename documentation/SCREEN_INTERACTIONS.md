# Screen Interactions Specification — Phase 0

**Scope:** Observable interactive contracts for all `43` surfaces (`SCR-001`–`SCR-036`, `MOD-001`–`MOD-007`). Any rule not directly observable from `2.png`–`7.png` is marked `UNKNOWN – NEED EVIDENCE`.

---

## 1. Global & Cross-Screen Interaction Rules

| Element | Observable Behavior | Unverified Rules (`UNKNOWN – NEED EVIDENCE`) |
| :--- | :--- | :--- |
| **5-Tab Bottom Bar** (`SCR-011`, `SCR-021`, `SCR-023`, `SCR-027`, `SCR-029`) | Fixed 5 slots: `Home`, `Search`, Center `+` (coral circle -> `X` when `MOD-005` open), `Shorts`, `Profile`. `SCR-027` always uses dark bar styling. | Deep-link reset-to-top on re-tap, double-tap `Profile` for quick switch, unread dot indicators. |
| **Theme Switching** | Light vs. Dark mode controlled by `Dark Theme` switch on `SCR-031`. | System OS dark-mode auto-follow vs. manual override; server persistence vs. AsyncStorage. |
| **Text Inputs** | Neutral rounded container; focused field receives coral outline (`2.png R2C2`, `2.png R2C5`, `3.png R3C4`). | Exact validation regexes, max character lengths, inline error banner placement. |
| **Primary Pill Buttons** | Muted coral when inactive/empty (`2.png R2C1`), solid coral when ready (`2.png R2C3`). | Loading spinner inside button vs. full-screen overlay during async API submission. |
| **Follow / Following Pills** | Toggles between solid coral `Follow` and outlined/muted `Following` (`SCR-010`, `SCR-014`, `SCR-020`, `SCR-023`). | Optimistic UI rollback on failure; private-account `"Requested"` state. |

---

## 2. Per-Screen & Overlay Interaction Matrix

| ID | Interactive Controls | Observable Feedback | Unverified / Edge Behaviors (`UNKNOWN – NEED EVIDENCE`) |
| :--- | :--- | :--- | :--- |
| `SCR-001` | Auto-launch timer | Bottom coral dot spinner animates | Auth token refresh timeout & offline retry path |
| `SCR-002` | `Next`, `Skip`, 3-dot indicator | Advances slides `1 -> 2 -> 3` | Swipe gesture support; slide 3 CTA label (`Next` vs `Get Started`) |
| `SCR-003` | Back, `Continue with Facebook/Google/Apple`, `Sign in with password`, `Sign up` | Navigates to OAuth or `SCR-005`/`SCR-004` | OAuth failure/cancellation UI; new vs. returning user branching |
| `SCR-004` | Email input, Password input, Eye toggle, `Remember me` checkbox, `Sign up`, 3 OAuth icons, `Sign in` | Keyboard slides up; active input gets coral border; button activates when filled | Email format check, password strength rules, duplicate email error state |
| `SCR-005` | Email input, Password input, Eye toggle, `Remember me`, `Sign in`, `Forgot the password?`, OAuth icons, `Sign up` | Same focus/fill/activation states as `SCR-004` | Invalid credentials error UI, brute-force lockout, account lookup before `SCR-006` |
| `SCR-006` | Back, `via SMS` card, `via Email` card, `Continue` | Selected card displays coral border | Unverified phone/email fallback if user lacks one contact method |
| `SCR-007` | Back, 4 OTP boxes, custom `0-9` numeric keypad, `Resend code`, `Verify` | Active digit box highlighted in coral; countdown text (`55 s`); `Verify` turns bright coral | Timer duration, resend cooldown, wrong-OTP shake/error message, max attempts |
| `SCR-008` | Back, New Password, Confirm Password, 2 eye toggles, `Remember me`, `Continue` | Unfilled vs. filled button activation | Mismatch/weak-password validation message |
| `MOD-001` | `Go to Homepage` | Centered modal over dimmed `SCR-008` | Whether user enters `SCR-011` authenticated or returns to `SCR-005` |
| `SCR-009` | Back, Avatar pencil badge, 6 inputs (`Full Name`, `Username`, `DOB`, `Email`, `Phone` + flag, `Occupation`), `Continue` | Populates profile fields | Avatar picker/cropper UI, DOB date-picker modal, country-code picker modal, username availability check |
| `SCR-010` | Back, Search input, `Follow`/`Following` pills, `Continue` | Per-row pill toggle | Live search debounce, whether `0` follows allowed on `Continue` |
| `SCR-011` | Top Heart/Inbox, Stories tray (`You +` & user rings), Post `...`, Heart, Comment, Share, Bookmark, Bottom nav | Feed scrolls vertically; stories scroll horizontally; like/bookmark states | Double-tap photo to like, multi-image carousel posts, pull-to-refresh, `...` menu items, Share sheet |
| `SCR-012` | `...` menu, `Send Message` input, Heart icon, Share icon | Top segment progress bar + full-screen media | Tap left/right edges for prev/next story, long-press pause, swipe down dismiss, `...` options |
| `SCR-013` | Back, Share, Comment Heart toggles, `Reply` links, `"Your comment..."` input + `Post` | Keyboard opens; input shows typed text (`"So adorable!"`) | Nested reply indentation & target indicator, comment delete/report, Dark mode layout |
| `SCR-014` | Back, `Follow`/`Following` pills, notification rows | Grouped by `Today`, `Yesterday`, `December 22, 2024` | Mark-as-read trigger, target when tapping post thumbnail |
| `SCR-015` | Back, `+`, Video icon, `...`, Search, `Recently` strip, `Requests`, thread rows | Unread numeric badges (`2`, `1`) and online indicator dots | Thread swipe actions (mute/delete), `+` new chat flow, video icon quick-call picker, empty inbox |
| `SCR-016` | Back, request thread rows | Scrollable list of message requests | Accept/Decline/Delete controls inside a request; Light mode styling |
| `SCR-017` | Back, Phone, Video, `...`, shared-post card, `"Type message..."` bar, Send circle | Outgoing coral bubble + timestamp (`10:01`); incoming gray bubble (`10:00`) | Voice note hold-to-record, attachment/emoji pickers, typing indicator, delivery/read ticks |
| `SCR-018` | Back, Hang-up (`X`), Video toggle, Speaker toggle | Live timer (`04:26 minutes`) | Separate Mic Mute button (none visible), incoming call answer screen, reconnect/end states |
| `SCR-019` | Back, Hang-up (`X`), Camera toggle, Speaker toggle | Full-screen remote video + bottom-right PiP self-view | Camera flip front/back, draggable PiP, mic mute, poor-connection state |
| `SCR-020` | Back, Bell icon, `...`, `Follow`, `Message`, Website link, Highlights, `Feeds`/`Shorts`/`Tag` tabs | Sticky tab switch updates 3-col grid | Bell notification settings, `Followers`/`Following` tap lists, Highlight viewer, Private account state |
| `MOD-002` | Backdrop dismiss, 7 menu rows (`Report...`, `Block`, `About this Account`, `Restrict`, `Hide Your Story`, `Copy Profile URL`, `Share this Profile`) | Bottom sheet overlay over dimmed `SCR-020` | Confirmation dialogs and downstream screens for `Report`, `Block`, `About`, `Restrict`, `Hide Story` |
| `SCR-021` | Search input tap, 4 filter chips (`Trending`, `Discover`, `Posts`, `Shorts`), media tiles | Active chip highlighted in coral | Filter chip reload behavior, photo tile detail target |
| `SCR-022` | Search input + clear, `See All`, recent rows + `X` clear buttons | Keyboard active; coral focused border | Autocomplete suggestions while typing vs. static `Recent` list; `See All` modal |
| `SCR-023` | Search input, 4 category tabs (Accounts, Audio, Tags, Places), `Follow` pills, result rows | Coral underline under active tab; distinct row layouts per tab | Empty search results state, pagination behavior |
| `SCR-024` | Back, Share, `...`, `Save Audio`, Play/Pause, Scrubber (`01:37`), Shorts grid | Scrubber & play button preview audio track | Saved-audio state label (`Saved`), Share/`...` actions |
| `SCR-025` | Back, `Follow`, `Top`/`Recent`/`Shorts` sub-tabs, media grid | Sub-tab switch | Followed state label (`Following`) |
| `SCR-026` | Back, `More Information`, Map preview, `Top`/`Recent`/`Shorts` sub-tabs, media grid | Light/Dark theme map tile | Map pan/zoom vs. static image, `More Information` screen |
| `SCR-027` | Camera icon, Play/Pause tap, Right rail (Heart, Comment, Share, `...`, Audio disc), `Follow`, Audio ticker | Full-screen vertical player | Vertical swipe snapping, progress scrubber, Mute/Unmute tap |
| `MOD-003` | Drag handle/backdrop, Comment Heart, `Reply`, `"Your comment..."` + `Post` | Keyboard pushes sheet content up (`3.png R5C4`, `6.png R5C3`) | Reply nesting, comment pagination |
| `MOD-004` | Drag handle/backdrop, `Report...`, `Not Interest`, `Copy Link`, `Share to...`, `Save`, `Remix this Shorts` | Bottom sheet over `SCR-027` | `Report...` & `Remix this Shorts` flows; `Not Interest` feed removal behavior |
| `MOD-005` | `X` close, `Post`, `Story`, `Shorts`, `Live` | Floating popover above center tab button | Light mode variant; all 4 capture/creation flows |
| `SCR-028` | Back, Cover badge, Caption/Hashtags input, `Also Share to Feed` switch, 5 chevron rows, `Share`, `Save Draft` | Switch toggle; text entry | `Crop Profile Image` [sic] screen, `Tag People`, `Rename Audio`, `Add Location`, `Advanced Settings`, Drafts storage |
| `SCR-029` | `john_doe v` dropdown, `+`, Edit pencil, `...`, Avatar edit, `Add` highlight, Highlights, `Feeds`/`Shorts`/`Tag` tabs | Profile overview & 3-col grids | `Add` highlight flow, avatar quick-edit, post/followers tap targets |
| `MOD-006` | Account radio rows (`5` shown), `Add Account >` | Radio dot indicates active account | Max linked accounts limit, token refresh/re-auth when switching |
| `SCR-030` | Back, 8 form fields, `Switch to Professional Account`, `Update` | Editable profile form | Gender dropdown options, Phone verification on change, Professional Account flow |
| `MOD-007` | Backdrop/handle, 8 menu rows | Bottom sheet over dimmed `SCR-029` | `Saved` and `Information Center` target screens |
| `SCR-031` | Back, 8 settings rows, `Dark Theme` switch, `Add or Switch Account`, `Logout john_doe`, `Logout All Accounts` | Switch ON (`7.png`) / OFF (`4.png`) toggles theme | All 8 child settings screens; Logout confirmation modal |
| `SCR-032` | Back, `Post Archive v` dropdown, `...`, grid tiles | 3-col archive grid | Dropdown options (Story Archive?), `...` menu, unarchive/delete post action; Dark mode variant |
| `SCR-033` | Back, 9 activity rows | List navigation menu | All 8 non-Archive child screens; Light mode variant |
| `SCR-034` | Back, Share icon, `Scan QR Code` button | Full coral gradient card | Share image vs. link; QR scanner camera screen (`Scan QR Code`) |
| `SCR-035` | Back, Search, `Clear All`, `See All`, row checkboxes, `Done` | Checked coral checkboxes on selected users | Whether `Done` persists batch PUT vs. immediate toggle |
| `SCR-036` | Back, Search, `Remove All`, `See All`, `Remove`/`Add` pills, `Confirm Favorites` | Toggles user between selected & suggested | Whether `Confirm Favorites` commits batch vs. immediate mutation |
