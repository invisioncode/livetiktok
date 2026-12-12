import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "TikTokLiveFeasibility",
  slug: "tiktok-live-feasibility",
  version: "0.1.0",
  scheme: "tiktoklive",
  orientation: "portrait",
  userInterfaceStyle: "dark",
  ios: {
    supportsTablet: false,
    bundleIdentifier: "com.tiktoklive.feasibility",
    infoPlist: {
      NSCameraUsageDescription: "Camera access is required when broadcasting on stage.",
      NSMicrophoneUsageDescription: "Microphone access is required when broadcasting on stage.",
    },
  },
  android: {
    package: "com.tiktoklive.feasibility",
    permissions: [
      "android.permission.CAMERA",
      "android.permission.RECORD_AUDIO",
      "android.permission.MODIFY_AUDIO_SETTINGS",
      "android.permission.BLUETOOTH_CONNECT",
    ],
  },
  web: {
    bundler: "metro",
  },
  plugins: [
    "expo-router",
    [
      "@config-plugins/react-native-webrtc",
      {
        cameraPermission: "Allow $(PRODUCT_NAME) to access your camera when on stage.",
        microphonePermission: "Allow $(PRODUCT_NAME) to access your microphone when on stage.",
      },
    ],
  ],
};

export default config;
