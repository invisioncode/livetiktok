# Hướng dẫn Tích hợp & Build LiveTikTok trên Codemagic CI/CD

**Phạm vi:** Hướng dẫn cấu hình [codemagic.yaml](file:///e:/tiktok/codemagic.yaml) để build trực tiếp ứng dụng mobile `@tiktok-live/mobile` (**Expo SDK 58**, **React Native 0.88.2**, **`react-native-webrtc@155.0.2`**) thành **Android APK / AAB** và **iOS IPA** trên Codemagic, không dùng Expo Go và không phụ thuộc EAS Build.

> **Bảo mật bắt buộc:** Không bao giờ nhập `SFU_APP_SECRET`, `TURN_KEY_API_TOKEN`, `JWT_SECRET`, `ROOM_TOKEN_SECRET`, hay Cloudflare API token vào Codemagic hoặc biến `EXPO_PUBLIC_*`. Các secret này chỉ tồn tại trên Cloudflare Workers (`apps/api`).

---

## 1. Kiến trúc & Ma trận Tương thích đã Xác minh

| Thành phần | Giá trị trong Repo | Yêu cầu CI trên Codemagic |
| :--- | :--- | :--- |
| **Package manager** | `npm` workspaces (`package-lock.json` ở root) | Chạy `npm ci` ở thư mục root |
| **Node.js** | Local `24.14.1` (`react-native@0.88.2` đòi `^22.13.0 \|\| ^24.3.0 \|\| >= 26.0.0`) | `node: 24.14.1` |
| **Expo / Native** | `expo@~58.1.3`, `expo-dev-client@~58.0.23`, `expo-router@~58.1.0` | `expo prebuild --clean --no-install` |
| **WebRTC Native** | `react-native-webrtc@155.0.2` + `@config-plugins/react-native-webrtc@15.0.2` | Android permissions + iOS `JitsiWebRTC` CocoaPod |
| **Android Gradle / SDK** | Gradle `9.4.1`, AGP `9.2.1`, `compileSdk 37`, `targetSdk 36`, `minSdk 24`, NDK `27.1.12297006` | `java: 17`, `ubuntu: 24.04` |
| **iOS / Xcode** | Expo SDK 58 + `com.livetiktok.app` (`Info.plist` camera/mic/background audio) | `instance_type: mac_mini_m2`, `xcode: latest` (Xcode 26.4+), `cocoapods: default` |

### Lưu ý về Gói Miễn phí (Free Tier) vs Trả phí trên Codemagic
- **`mac_mini_m2`**: Codemagic tài khoản cá nhân có **500 phút build miễn phí/tháng**. Các workflow iOS dùng `mac_mini_m2`.
- **`linux_x2`**: Theo tài liệu Codemagic, máy Linux (`$0.045/phút`) **không nằm trong 500 phút miễn phí** và yêu cầu bật thanh toán (Billing / Team plan).
  - Nếu bạn đang dùng gói **Free cá nhân** chưa bật billing và muốn chạy workflow Android miễn phí, chỉ cần đổi `instance_type: linux_x2` (và bỏ dòng `ubuntu: 24.04`) sang `instance_type: mac_mini_m2` trên các workflow Android vì `mac_mini_m2` cũng cài sẵn Android SDK và JDK 17.

---

## 2. Kết nối Repository GitHub & Chọn `codemagic.yaml`

1. Đăng nhập https://codemagic.io bằng tài khoản GitHub (`invisioncode`).
2. Nhấn **Add application** -> chọn GitHub -> chọn repository **`invisioncode/livetiktok`**.
3. Chọn **React Native App** (hoặc **Configure via `codemagic.yaml`**) để Codemagic đọc file [codemagic.yaml](file:///e:/tiktok/codemagic.yaml) ở thư mục root.

---

## 3. Cấu hình Biến Môi trường (`EXPO_PUBLIC_API_BASE_URL`)

Mở **App settings** -> **Environment variables** -> tạo Group tên **`livetiktok_mobile_env`**:

| Biến | Bắt buộc? | Ví dụ / Mô tả |
| :--- | :--- | :--- |
| `EXPO_PUBLIC_API_BASE_URL` | **Có** | URL Worker API đang chạy (VD: `https://tiktok-live-api-staging.<subdomain>.workers.dev`). Các workflow `preview`/`production` validate chặt HTTPS (cấm `localhost`/`.example`), còn `EXPO_PUBLIC_APP_ENV` được set sẵn trong từng workflow của [codemagic.yaml](file:///e:/tiktok/codemagic.yaml). |
| `APP_STORE_APP_ID` | Tùy chọn | Numeric App ID trong App Store Connect -> General -> App Information (nếu muốn workflow `ios-production` tự tăng `CFBundleVersion` theo TestFlight). |

*Không thêm bất kỳ secret backend nào vào group này.*

---

## 4. Thiết lập Android Keystore (Cho Production AAB & Signed Preview APK)

1. Tạo keystore release trên máy cá nhân (nếu chưa có — **lưu trữ file `.jks` và mật khẩu ngoài Git, tuyệt đối không commit vào repo**):
   ```powershell
   keytool -genkeypair -v -storetype PKCS12 -keystore livetiktok-release.keystore -alias livetiktok -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Trong Codemagic UI: **Team settings** (hoặc **App settings**) -> **codemagic.yaml settings** -> **Code signing identities** -> **Android keystores**:
   - Upload file keystore `.keystore` / `.jks`.
   - Nhập Keystore password, Key alias, Key password.
   - Đặt **Reference name** chính xác là: **`livetiktok_android_keystore`**.
3. Script [configure-android-signing.mjs](file:///e:/tiktok/scripts/configure-android-signing.mjs) sẽ tự đọc `CM_KEYSTORE_PATH`, `CM_KEYSTORE_PASSWORD`, `CM_KEY_ALIAS`, `CM_KEY_PASSWORD` do Codemagic inject sau khi `expo prebuild` sinh `apps/mobile/android/app/build.gradle`.
   - **`android-production` (Workflow B)** dùng cờ `--require-keystore`: sẽ báo lỗi ngay nếu chưa gắn keystore (ngăn build nhầm AAB ký debug).
   - **`android-preview` (Workflow A)** dùng release keystore nếu đã cấu hình, hoặc fallback debug keystore nếu chưa upload keystore (chỉ dùng để cài test nội bộ).

---

## 5. Thiết lập Apple Developer Signing & App Store Connect API Key (Cho iOS)

### Điều kiện tiên quyết bên phía Apple
- Có tài khoản **Apple Developer Program** còn hiệu lực (`$99/năm`).
- Trong **Certificates, Identifiers & Profiles**, đăng ký Bundle ID: **`com.livetiktok.app`** (khớp với `ios.bundleIdentifier` trong [app.config.ts](file:///e:/tiktok/apps/mobile/app.config.ts)).
- Nếu chạy **`ios-development`** hoặc **`ios-preview`** (Ad-Hoc): phải đăng ký trước **UDID của các iPhone thử nghiệm** trong **Devices** trên Apple Developer Portal để profile cấp phép cài được lên máy thật.

### Tạo và gắn App Store Connect API Key vào Codemagic
1. Truy cập **App Store Connect** -> **Users and Access** -> **Integrations** -> **App Store Connect API**.
2. Tạo khóa mới với quyền **App Manager** (hoặc Admin), tải file `.p8` (chỉ tải được 1 lần), ghi lại **Issuer ID** và **Key ID**.
3. Trong Codemagic UI: **Team settings** -> **Integrations** -> **Developer Portal** -> **Add key** (hoặc App settings -> **Integrations** -> **Codemagic Developer Portal**):
   - Đặt tên Integration chính xác là: **`livetiktok_app_store_connect`**.
   - Nhập Issuer ID, Key ID và upload file `.p8`.
4. Các workflow `ios-development`, `ios-preview`, `ios-production` đã khai báo `integrations: app_store_connect: livetiktok_app_store_connect` cùng `app-store-connect fetch-signing-files ... --create` và `xcode-project use-profiles` nên không cần thao tác thủ công trên Xcode khi build.

---

## 6. Danh sách Workflow & Cách Chạy / Tải Artifact

Trên Codemagic UI, nhấn **Start new build** -> chọn nhánh **`main`** -> chọn một trong 6 workflow:

| Workflow ID | Tên hiển thị | Mục đích & Đầu ra (Artifacts) |
| :--- | :--- | :--- |
| `android-development` | Android Development APK | Build debug APK (`expo-dev-client`) -> `apps/mobile/android/app/build/outputs/apk/debug/*.apk` |
| `android-preview` | **Workflow A — Android Preview APK** | Build standalone Release APK cài trực tiếp lên Android -> `apps/mobile/android/app/build/outputs/apk/release/*.apk` |
| `android-production` | **Workflow B — Android Production AAB** | Build signed `.aab` nộp Google Play -> `apps/mobile/android/app/build/outputs/bundle/release/*.aab` + `mapping.txt` |
| `ios-development` | iOS Development IPA | Build Dev Client IPA (`Debug`) -> `build/ios/ipa/*.ipa` |
| `ios-preview` | **Workflow C — iOS Preview IPA** | Build Ad-Hoc Release IPA cài nội bộ lên iPhone đã đăng ký UDID -> `build/ios/ipa/*.ipa` |
| `ios-production` | **Workflow D — iOS Production IPA** | Build App Store `.xcarchive` & `.ipa` chuẩn TestFlight/App Store -> `build/ios/ipa/*.ipa` |

Sau khi build xong (màu xanh), vào trang chi tiết build -> tab **Artifacts** để tải `.apk`, `.aab` hoặc `.ipa`.

---

## 7. Kích hoạt Tự động Phát hành (Chỉ bật khi được Phê duyệt)

Mặc định trong `codemagic.yaml`, phần `publishing:` của **Workflow B (`android-production`)** và **Workflow D (`ios-production`)** đang được **comment lại** để không tự ý đẩy bản phát hành lên Google Play hoặc TestFlight/App Store khi bạn chưa kiểm thử xong. Khi sẵn sàng phát hành:
- Với **Android Play Store**: bỏ comment khối `publishing.google_play` và thêm `$GCLOUD_SERVICE_ACCOUNT_CREDENTIALS` (JSON Service Account có quyền Release Manager trong Google Play Console).
- Với **TestFlight**: bỏ comment khối `publishing.app_store_connect` (`submit_to_testflight: true`, giữ `submit_to_app_store: false` cho đến khi QA xong trên TestFlight).
