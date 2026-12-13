import { router, usePathname } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { COLORS, RADII } from "../theme/tokens";
import { PREVIEW_VIEWPORTS } from "./demo-data";
import { usePreview } from "./PreviewContext";

interface ScreenShortcut {
  id: string;
  label: string;
  match: (pathname: string) => boolean;
  onPress: () => void;
  requiresAuthOrDemo?: boolean;
}

export function WebPreviewFrame(props: { children: ReactNode }) {
  const {
    previewAllowed,
    demoMode,
    setDemoMode,
    setDemoSignedOut,
    viewport,
    setViewportId,
    fitToScreen,
    setFitToScreen,
  } = usePreview();

  const pathname = usePathname();
  const win = useWindowDimensions();

  // Production builds or native targets bypass the preview shell completely.
  if (!previewAllowed) {
    return <>{props.children}</>;
  }

  const navigateScreen = (
    target:
      | "/(auth)/login"
      | "/(auth)/register"
      | "/(tabs)"
      | "/(tabs)/create"
      | "/(tabs)/notifications"
      | "/(tabs)/profile"
      | "/settings"
      | "/room/demo-room-1",
    requiresAuthOrDemo: boolean,
  ) => {
    if (requiresAuthOrDemo && demoMode) {
      setDemoSignedOut(false);
    }
    if (target === "/room/demo-room-1") {
      router.push({
        pathname: "/room/[roomId]",
        params: {
          roomId: "demo-room-1",
          roomToken: "demo-preview-token",
          role: "HOST",
          autoPublish: "1",
        },
      });
      return;
    }
    router.push(target);
  };

  const shortcuts: ScreenShortcut[] = [
    {
      id: "login",
      label: "1. Login",
      match: (p) => p === "/login",
      onPress: () => navigateScreen("/(auth)/login", false),
    },
    {
      id: "register",
      label: "2. Register",
      match: (p) => p === "/register",
      onPress: () => navigateScreen("/(auth)/register", false),
    },
    {
      id: "feed",
      label: "3. Live Feed",
      match: (p) => p === "/" || p === "/index",
      onPress: () => navigateScreen("/(tabs)", true),
      requiresAuthOrDemo: true,
    },
    {
      id: "create",
      label: "4. Go Live",
      match: (p) => p === "/create",
      onPress: () => navigateScreen("/(tabs)/create", true),
      requiresAuthOrDemo: true,
    },
    {
      id: "room",
      label: "5. Live Room",
      match: (p) => p.startsWith("/room/"),
      onPress: () => navigateScreen("/room/demo-room-1", true),
      requiresAuthOrDemo: true,
    },
    {
      id: "alerts",
      label: "6. Alerts",
      match: (p) => p === "/notifications",
      onPress: () => navigateScreen("/(tabs)/notifications", true),
      requiresAuthOrDemo: true,
    },
    {
      id: "profile",
      label: "7. Profile",
      match: (p) => p === "/profile",
      onPress: () => navigateScreen("/(tabs)/profile", true),
      requiresAuthOrDemo: true,
    },
    {
      id: "settings",
      label: "8. Settings",
      match: (p) => p === "/settings",
      onPress: () => navigateScreen("/settings", true),
      requiresAuthOrDemo: true,
    },
  ];

  // Physical phone accessing `npm run preview:lan` renders full-screen without an artificial outer bezel.
  const isNarrowMobileBrowser = win.width < 520;

  if (isNarrowMobileBrowser) {
    return (
      <View style={styles.mobileRoot}>
        <View style={styles.mobileTopStrip}>
          <Pressable
            style={[styles.modePill, demoMode ? styles.mockPill : styles.realPill]}
            onPress={() => setDemoMode(!demoMode)}
          >
            <Text style={styles.modePillText}>
              {demoMode ? "MOCK MODE" : "REAL MODE"}
            </Text>
          </Pressable>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shortcutScroll}>
            {shortcuts.map((s) => {
              const active = s.match(pathname);
              return (
                <Pressable
                  key={s.id}
                  style={[styles.screenBtn, active && styles.screenBtnActive]}
                  onPress={s.onPress}
                >
                  <Text style={[styles.screenBtnText, active && styles.screenBtnTextActive]}>{s.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
        <View style={styles.mobileAppBody}>{props.children}</View>
      </View>
    );
  }

  const chromeReservedHeight = 148;
  const availableH = Math.max(360, win.height - chromeReservedHeight);
  const availableW = Math.max(320, win.width - 48);
  const scale = fitToScreen
    ? Math.min(1, availableH / (viewport.height + 24), availableW / (viewport.width + 24))
    : 1;

  return (
    <View style={styles.studioRoot}>
      <View style={styles.toolbar}>
        <View style={styles.toolbarRow}>
          <View style={styles.brandCluster}>
            <Text style={styles.studioTitle}>LiveTikTok UI Preview</Text>
            <View style={[styles.modeBadge, demoMode ? styles.mockPill : styles.realPill]}>
              <Text style={styles.modeBadgeText}>
                {demoMode ? "MOCK MODE · Demo Data (No SFU)" : "REAL MODE · Live API"}
              </Text>
            </View>
            <Pressable
              style={styles.toggleBtn}
              onPress={() => setDemoMode(!demoMode)}
            >
              <Text style={styles.toggleBtnText}>
                {demoMode ? "Switch to REAL API" : "Enable Demo Mode"}
              </Text>
            </Pressable>
          </View>

          <View style={styles.deviceCluster}>
            {PREVIEW_VIEWPORTS.map((preset) => {
              const selected = preset.id === viewport.id;
              return (
                <Pressable
                  key={preset.id}
                  style={[styles.presetBtn, selected && styles.presetBtnActive]}
                  onPress={() => setViewportId(preset.id)}
                >
                  <Text style={[styles.presetBtnText, selected && styles.presetBtnTextActive]}>
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
            <View style={styles.dimTag}>
              <Text style={styles.dimText}>
                {viewport.width}×{viewport.height}
              </Text>
            </View>
            <Pressable
              style={[styles.presetBtn, fitToScreen && styles.presetBtnActive]}
              onPress={() => setFitToScreen(!fitToScreen)}
            >
              <Text style={[styles.presetBtnText, fitToScreen && styles.presetBtnTextActive]}>
                {fitToScreen ? `Fit (${Math.round(scale * 100)}%)` : "1:1 px"}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.screensBar}>
          <Text style={styles.screensLabel}>Quick Screens:</Text>
          <View style={styles.shortcutWrap}>
            {shortcuts.map((s) => {
              const active = s.match(pathname);
              return (
                <Pressable
                  key={s.id}
                  style={[styles.screenBtn, active && styles.screenBtnActive]}
                  onPress={s.onPress}
                >
                  <Text style={[styles.screenBtnText, active && styles.screenBtnTextActive]}>{s.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.stageScroll}
        contentContainerStyle={styles.stageContainer}
      >
        <View
          style={{
            width: Math.round((viewport.width + 20) * scale),
            height: Math.round((viewport.height + 20) * scale),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={[
              styles.phoneChassis,
              {
                width: viewport.width + 20,
                height: viewport.height + 20,
                borderRadius: viewport.bezelRadius,
                transform: [{ scale }],
              },
            ]}
          >
            {viewport.notch === "island" && <View style={styles.dynamicIsland} />}
            {viewport.notch === "classic" && <View style={styles.classicNotch} />}
            {viewport.notch === "punch" && <View style={styles.punchHole} />}

            <View
              style={[
                styles.phoneViewport,
                {
                  width: viewport.width,
                  height: viewport.height,
                  borderRadius: Math.max(12, viewport.bezelRadius - 8),
                },
              ]}
            >
              {props.children}
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  mobileRoot: { flex: 1, backgroundColor: COLORS.bg },
  mobileTopStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: "#0c0e16",
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  mobileAppBody: { flex: 1 },
  studioRoot: { flex: 1, backgroundColor: "#05060b" },
  toolbar: {
    backgroundColor: "#0c0f18",
    borderBottomWidth: 1,
    borderBottomColor: "#22273a",
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  toolbarRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  brandCluster: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  studioTitle: { color: "#ffffff", fontSize: 14, fontWeight: "800" },
  modeBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADII.full },
  modeBadgeText: { color: "#ffffff", fontSize: 11, fontWeight: "800" },
  modePill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADII.full },
  modePillText: { color: "#ffffff", fontSize: 10, fontWeight: "800" },
  mockPill: { backgroundColor: "#b45309" },
  realPill: { backgroundColor: "#047857" },
  toggleBtn: {
    backgroundColor: "#1f2437",
    borderWidth: 1,
    borderColor: "#363e5c",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.sm,
  },
  toggleBtnText: { color: "#e5e7eb", fontSize: 11, fontWeight: "700" },
  deviceCluster: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
  presetBtn: {
    backgroundColor: "#141824",
    borderWidth: 1,
    borderColor: "#272d44",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADII.sm,
  },
  presetBtnActive: { backgroundColor: COLORS.primarySoft, borderColor: COLORS.primary },
  presetBtnText: { color: "#9ca3af", fontSize: 11, fontWeight: "600" },
  presetBtnTextActive: { color: COLORS.primary, fontWeight: "800" },
  dimTag: {
    backgroundColor: "#171c2b",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.sm,
  },
  dimText: { color: COLORS.accentCyan, fontSize: 11, fontWeight: "700" },
  screensBar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  screensLabel: { color: COLORS.textSecondary, fontSize: 11, fontWeight: "700" },
  shortcutWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center", flex: 1 },
  shortcutScroll: { flexDirection: "row", gap: 6, alignItems: "center" },
  screenBtn: {
    backgroundColor: "#161a28",
    borderWidth: 1,
    borderColor: "#262c42",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  screenBtnActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  screenBtnText: { color: "#d1d5db", fontSize: 11, fontWeight: "600" },
  screenBtnTextActive: { color: "#ffffff", fontWeight: "800" },
  stageScroll: { flex: 1 },
  stageContainer: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  phoneChassis: {
    backgroundColor: "#1b1f2e",
    borderWidth: 2,
    borderColor: "#333a54",
    padding: 8,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  dynamicIsland: {
    position: "absolute",
    top: 16,
    width: 94,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#040507",
    zIndex: 30,
  },
  classicNotch: {
    position: "absolute",
    top: 10,
    width: 120,
    height: 16,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    backgroundColor: "#040507",
    zIndex: 30,
  },
  punchHole: {
    position: "absolute",
    top: 15,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#040507",
    zIndex: 30,
  },
  phoneViewport: {
    overflow: "hidden",
    backgroundColor: COLORS.bg,
  },
});
