import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const memoryFallback = new Map<string, string>();

const TOKEN_KEYS = new Set(["lt_access_token", "lt_refresh_token"]);

function sanitizeSecureStoreKey(key: string): string {
  // expo-secure-store requires alphanumeric, '.', '-', and '_' characters
  return key.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export async function readStoredValue(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return memoryFallback.get(key) ?? null;
      }
    }
    return memoryFallback.get(key) ?? null;
  }

  try {
    const val = await SecureStore.getItemAsync(sanitizeSecureStoreKey(key));
    if (val !== null) return val;
  } catch {
    // Fallback if SecureStore unavailable in headless test runner
  }
  return memoryFallback.get(key) ?? null;
}

export async function writeStoredValue(key: string, value: string | null): Promise<void> {
  if (value === null) {
    memoryFallback.delete(key);
  } else {
    memoryFallback.set(key, value);
  }

  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        if (value === null) {
          window.localStorage.removeItem(key);
        } else {
          window.localStorage.setItem(key, value);
        }
      } catch {
        // Ignore storage quota errors
      }
    }
    return;
  }

  const safeKey = sanitizeSecureStoreKey(key);
  try {
    if (value === null) {
      await SecureStore.deleteItemAsync(safeKey);
    } else {
      await SecureStore.setItemAsync(safeKey, value, {
        keychainAccessible: TOKEN_KEYS.has(key)
          ? SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
          : SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      });
    }
  } catch {
    // Fallback remains in memoryFallback only if SecureStore throws
  }
}

export async function clearAuthTokens(): Promise<void> {
  await Promise.all([
    writeStoredValue("lt_access_token", null),
    writeStoredValue("lt_refresh_token", null),
  ]);
}
