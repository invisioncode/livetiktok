import { Platform } from "react-native";

const memoryStore = new Map<string, string>();

export function readPref(key: string): string | null {
  if (Platform.OS === "web" && typeof window !== "undefined" && window.localStorage) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memoryStore.get(key) ?? null;
    }
  }
  return memoryStore.get(key) ?? null;
}

export function writePref(key: string, value: string | null): void {
  if (value === null) {
    memoryStore.delete(key);
    if (Platform.OS === "web" && typeof window !== "undefined" && window.localStorage) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore storage quota errors
      }
    }
    return;
  }
  memoryStore.set(key, value);
  if (Platform.OS === "web" && typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota errors
    }
  }
}
