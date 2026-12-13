import {
  validatePublicApiBaseUrl,
  type ApiUrlValidationResult,
  type AppDeploymentEnvironment,
} from "@tiktok-live/shared-types";
import { Platform } from "react-native";

declare const __DEV__: boolean;

export function getMobileDeploymentEnv(): AppDeploymentEnvironment {
  const raw = (process.env.EXPO_PUBLIC_APP_ENV ?? "").trim().toLowerCase();
  if (raw === "production" || raw === "staging" || raw === "development") {
    return raw;
  }
  return typeof __DEV__ !== "undefined" && __DEV__ ? "development" : "production";
}

/**
 * UI Preview & Demo Mode is STRICTLY restricted to Web non-production builds.
 * Native iOS / Android builds and production environments NEVER enable Demo Mode.
 */
export function isWebPreviewAllowed(envMode: AppDeploymentEnvironment = getMobileDeploymentEnv()): boolean {
  if (Platform.OS !== "web") return false;
  if (envMode === "production") return false;
  if (process.env.EXPO_PUBLIC_UI_PREVIEW === "true") return true;
  return typeof __DEV__ !== "undefined" && __DEV__;
}

export function isInitialDemoModeEnabled(envMode: AppDeploymentEnvironment = getMobileDeploymentEnv()): boolean {
  if (!isWebPreviewAllowed(envMode)) return false;
  if (process.env.EXPO_PUBLIC_UI_PREVIEW === "true") return true;
  return envMode === "development" && !process.env.EXPO_PUBLIC_API_BASE_URL;
}

export function getInitialMobileApiConfig(): {
  envMode: AppDeploymentEnvironment;
  validation: ApiUrlValidationResult;
  allowDevAuth: boolean;
  previewAllowed: boolean;
} {
  const envMode = getMobileDeploymentEnv();
  const validation = validatePublicApiBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL, envMode);
  return {
    envMode,
    validation,
    allowDevAuth: envMode === "development",
    previewAllowed: isWebPreviewAllowed(envMode),
  };
}
