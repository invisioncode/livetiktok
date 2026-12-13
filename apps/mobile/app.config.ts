import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "LiveTikTok",
  slug: "livetiktok",
  version: "0.2.0",
  scheme: "livetiktok",
  orientation: "portrait",
  userInterfaceStyle: "dark",
  ios: {
    supportsTablet: false,
    bundleIdentifier: "com.livetiktok.app",
    infoPlist: {
      NSCameraUsageDescription:
        "Camera access is required when you go live as a host or join a livestream stage as a guest.",
      NSMicrophoneUsageDescription:
        "Microphone access is required when broadcasting on stage in a livestream room.",
      UIBackgroundModes: ["audio"],
    },
  },
  android: {
    package: "com.livetiktok.app",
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
    "expo-secure-store",
    [
      "@config-plugins/react-native-webrtc",
      {
        cameraPermission:
          "Allow $(PRODUCT_NAME) to access your camera when hosting or joining a stage.",
        microphonePermission:
          "Allow $(PRODUCT_NAME) to access your microphone when hosting or joining a stage.",
      },
    ],
  ],
};

export default config;
