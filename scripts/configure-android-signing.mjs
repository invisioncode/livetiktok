#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const args = new Set(process.argv.slice(2));
const requireKeystore = args.has("--require-keystore");

const mobileDir = path.resolve(process.cwd(), "apps/mobile");
const manifestPath = path.join(mobileDir, "android/app/src/main/AndroidManifest.xml");
const gradlePath = path.join(mobileDir, "android/app/build.gradle");

if (!fs.existsSync(manifestPath)) {
  console.error(`[ERROR] AndroidManifest.xml not found at ${manifestPath}. Run expo prebuild first.`);
  process.exit(1);
}
if (!fs.existsSync(gradlePath)) {
  console.error(`[ERROR] app/build.gradle not found at ${gradlePath}. Run expo prebuild first.`);
  process.exit(1);
}

// 1. Verify required WebRTC & audio permissions survived Expo Prebuild
const manifest = fs.readFileSync(manifestPath, "utf8");
const requiredPermissions = [
  "android.permission.CAMERA",
  "android.permission.RECORD_AUDIO",
  "android.permission.MODIFY_AUDIO_SETTINGS",
  "android.permission.BLUETOOTH_CONNECT",
];
for (const perm of requiredPermissions) {
  if (!manifest.includes(perm)) {
    console.error(`[ERROR] Missing required Android permission in AndroidManifest.xml: ${perm}`);
    process.exit(1);
  }
}
console.log("[PASS] Verified all required WebRTC permissions in AndroidManifest.xml.");

// 2. Configure release keystore signing in build.gradle when CM_KEYSTORE_* env vars exist
const keystoreVars = [
  "CM_KEYSTORE_PATH",
  "CM_KEYSTORE_PASSWORD",
  "CM_KEY_ALIAS",
  "CM_KEY_PASSWORD",
];
const missing = keystoreVars.filter((name) => !process.env[name]);

if (missing.length > 0) {
  if (requireKeystore) {
    console.error(
      `[ERROR] Release keystore is required for Production AAB. Missing Codemagic env vars: ${missing.join(", ")}.`,
    );
    console.error(
      "Upload an Android keystore in Codemagic Code signing identities and reference it under environment.android_signing.",
    );
    process.exit(1);
  }
  console.log(
    `[INFO] No Codemagic Android keystore env vars detected (${missing.join(", ")}). Keeping Expo default debug signing for internal preview/dev APK.`,
  );
  process.exit(0);
}

let gradle = fs.readFileSync(gradlePath, "utf8");
if (!gradle.includes("signingConfigs {")) {
  console.error("[ERROR] Could not locate signingConfigs block in apps/mobile/android/app/build.gradle.");
  process.exit(1);
}

if (!gradle.includes("CM_KEYSTORE_PATH")) {
  const releaseSigningBlock = `signingConfigs {
        release {
            if (System.getenv("CM_KEYSTORE_PATH")) {
                storeFile file(System.getenv("CM_KEYSTORE_PATH"))
                storePassword System.getenv("CM_KEYSTORE_PASSWORD")
                keyAlias System.getenv("CM_KEY_ALIAS")
                keyPassword System.getenv("CM_KEY_PASSWORD")
            }
        }
        debug {`;

  gradle = gradle.replace("signingConfigs {\n        debug {", releaseSigningBlock);
  gradle = gradle.replace("signingConfigs {\r\n        debug {", releaseSigningBlock);

  const updated = gradle.replace(
    /(\brelease\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
    "$1signingConfig signingConfigs.release",
  );
  if (updated === gradle) {
    console.error("[ERROR] Failed to switch buildTypes.release.signingConfig to signingConfigs.release.");
    process.exit(1);
  }
  gradle = updated;
  fs.writeFileSync(gradlePath, gradle, "utf8");
}

console.log("[PASS] Configured release signingConfig via Codemagic CM_KEYSTORE_* environment variables.");
