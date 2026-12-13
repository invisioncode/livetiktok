# GitHub Actions CI/CD & Security Guide — LiveTikTok

Hướng dẫn cấu hình, theo dõi và bảo vệ nhánh cho bộ 3 workflow GitHub Actions trong [.github/workflows/](file:///e:/tiktok/.github/workflows). Không workflow nào tự động deploy Cloudflare production hoặc sử dụng secret thật.

---

## 1. Tổng quan Workflows

| Workflow File | Tên hiển thị | Trigger | Nhiệm vụ chính |
| :--- | :--- | :--- | :--- |
| [ci.yml](file:///e:/tiktok/.github/workflows/ci.yml) | **CI** | `push` (`main`, `develop`), `pull_request` (`main`, `develop`), `workflow_dispatch` | Chạy song song 4 job: `Typecheck` (`wrangler types` + `npm run typecheck`), `Tests` (`npm test` cho unit + Cloudflare Workers Miniflare), `Build` (`admin` + `feasibility-web` + upload artifacts), `Mobile Web Export` (`apps/mobile` typecheck + Expo Web export + upload `mobile-web-dist`). |
| [security.yml](file:///e:/tiktok/.github/workflows/security.yml) | **Security** | `push` (`main`, `develop`), `pull_request` (`main`, `develop`), `schedule` (hằng tuần thứ Hai 03:17 UTC), `workflow_dispatch` | Quét `Gitleaks` toàn bộ source + git history; phân tích `CodeQL` (`javascript-typescript`, query suite `security-and-quality`) và upload SARIF; chạy `Dependency Review` trên PR (CVE >= `high`, cấm license GPL/AGPL); chạy `npm audit` chỉ-đọc thống kê Critical/High/Medium/Low và upload JSON report. |
| [mobile-preview.yml](file:///e:/tiktok/.github/workflows/mobile-preview.yml) | **Mobile UI Preview** | `push` & `pull_request` (`main`, `develop`) khi `apps/mobile/**`, `packages/**`, `package*.json` đổi; `workflow_dispatch` | `npm ci`, mobile `typecheck`, xác thực `expo config --type prebuild --json` (đảm bảo giữ nguyên `@config-plugins/react-native-webrtc` & `expo-secure-store`), export Expo Web UI preview (`dist`), kiểm tra đủ 8 route JS chunks + quét rò rỉ secret, và upload artifact `mobile-ui-preview-web`. |

> **Lưu ý quan trọng:** Artifact `mobile-ui-preview-web` (và `mobile-web-dist`) **chỉ là bản Web tĩnh để duyệt giao diện UI Preview**, **không** phải file cài đặt Android `.apk`/`.aab` hoặc iOS `.ipa`. Bản native build được tạo bởi [codemagic.yaml](file:///e:/tiktok/codemagic.yaml).

---

## 2. Cấu hình Branch Protection & Required Status Checks

Để chặn merge Pull Request khi CI hoặc quét bảo mật chưa đạt:

1. Mở GitHub repository -> **Settings** -> **Branches** -> **Add branch protection rule** (hoặc **Rules -> Rulesets -> New branch ruleset**).
2. Nhập Branch name pattern: **`main`** (và lặp lại cho **`develop`** nếu sử dụng nhánh này).
3. Bật các tùy chọn bắt buộc:
   - **Require a pull request before merging**
   - **Require status checks to pass before merging**
   - **Require branches to be up to date before merging** *(khuyến nghị)*
4. Tìm và chọn chính xác **5 Required Status Checks** sau:
   - `CI / Typecheck` *(hiển thị tên job `Typecheck` trong workflow `CI`)*
   - `CI / Tests` *(job `Tests` trong workflow `CI`)*
   - `CI / Build` *(job `Build` trong workflow `CI`)*
   - `CI / Mobile Web Export` *(job `Mobile Web Export` trong workflow `CI`)*
   - `Security / CodeQL` *(job `CodeQL` trong workflow `Security`)*
5. Nhấn **Create** / **Save changes**.

---

## 3. Secrets & Quyền GitHub Cần Lưu Ý

- **Không cần Cloudflare credentials** (`CLOUDFLARE_API_TOKEN`, `SFU_APP_SECRET`, `TURN_KEY_API_TOKEN`, `JWT_SECRET`, `ROOM_TOKEN_SECRET`) để chạy bất kỳ workflow nào ở trên; Worker tests sử dụng Miniflare local bindings từ `apps/api/vitest.config.ts`.
- **`GITLEAKS_LICENSE` (Tùy thuộc loại repo):**
  - Với repository **public** hoặc **tài khoản cá nhân** miễn phí theo chính sách Gitleaks: có thể để trống.
  - Với repository **private thuộc GitHub Organization**: bắt buộc cấu hình secret **`GITLEAKS_LICENSE`** tại **Settings -> Secrets and variables -> Actions -> New repository secret**, nếu không bước `gitleaks/gitleaks-action@v2` sẽ báo lỗi thiếu license.
- **GitHub CodeQL & Dependency Review:**
  - Hoạt động miễn phí trên **Public repository** (hãy bật **Settings -> Code security and analysis -> Dependency graph** để `Dependency Review` chạy trên Pull Request).
  - Nếu chuyển repo sang **Private Organization**, cần **GitHub Advanced Security (GHAS)** để upload CodeQL SARIF (`security-events: write`) và dùng `dependency-review-action`.

---

## 4. Cách Xem Kết Quả & Tải Artifact Mobile UI Preview

1. Trên GitHub, vào tab **Actions** của repository `invisioncode/livetiktok`.
2. Chọn workflow **CI**, **Security**, hoặc **Mobile UI Preview** và nhấn vào run tương ứng với commit/PR.
3. Để xem cảnh báo CodeQL SARIF: vào tab **Security -> Code scanning**.
4. Để tải bản duyệt giao diện Mobile Web:
   - Mở một run xanh của **Mobile UI Preview** -> kéo xuống mục **Artifacts** -> tải **`mobile-ui-preview-web`** (giải nén và serve tĩnh bằng `npx serve dist` để xem UI; lưu ý đây không phải native APK/IPA).
5. Để xem thống kê lỗ hổng npm:
   - Mở run của **Security -> npm Audit** để xem **Summary** phân loại Critical / High / Medium / Low hoặc tải **`npm-audit-report`**.
