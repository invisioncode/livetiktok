import type { AudienceSubscriptionPolicy } from "@tiktok-live/shared-types";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useAuth } from "../src/context/AuthContext";
import { usePreview } from "../src/preview/PreviewContext";
import { COLORS, RADII, SPACING } from "../src/theme/tokens";

export default function SettingsScreen() {
  const {
    envMode,
    apiBaseUrl,
    apiUrlError,
    setApiBaseUrl,
    defaultPolicy,
    setDefaultPolicy,
    preferredRid,
    setPreferredRid,
    user,
    logout,
  } = useAuth();
  const { previewAllowed, demoMode, setDemoMode } = usePreview();

  const handleLogout = async () => {
    await logout();
    router.replace("/(auth)/login");
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.title}>Account State</Text>
        <Text style={styles.meta}>
          Mode: {demoMode ? "MOCK MODE (UI Preview Demo)" : `REAL MODE (${envMode})`}
        </Text>
        <Text style={styles.meta}>User ID: {user?.user_id}</Text>
        <Text style={styles.meta}>Status: {user?.account_status ?? "ACTIVE"}</Text>
        <Text style={styles.meta}>System Role: {user?.system_role ?? "USER"}</Text>
        {previewAllowed && (
          <Pressable
            style={[styles.option, demoMode && styles.optionActive]}
            onPress={() => setDemoMode(!demoMode)}
          >
            <Text style={styles.optionText}>
              {demoMode ? "Disable Demo Mode (Use Real API)" : "Enable Demo Mode (Offline UI Preview)"}
            </Text>
          </Pressable>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>API Base URL</Text>
        <TextInput
          style={styles.input}
          value={apiBaseUrl}
          editable={envMode === "development"}
          onChangeText={(next) => {
            void setApiBaseUrl(next);
          }}
          autoCapitalize="none"
          placeholderTextColor={COLORS.textMuted}
        />
        {apiUrlError && <Text style={[styles.meta, { color: COLORS.danger }]}>{apiUrlError}</Text>}
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Default Viewer Video Policy</Text>
        {(
          [
            ["HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO", "Host + Active Speaker Video (All Stage Audio)"],
            ["ALL_STAGE_VIDEO", "All Stage Video"],
            ["AUDIO_ONLY", "Audio Only"],
          ] as ReadonlyArray<[AudienceSubscriptionPolicy, string]>
        ).map(([p, label]) => (
          <Pressable
            key={p}
            style={[styles.option, defaultPolicy === p && styles.optionActive]}
            onPress={() => setDefaultPolicy(p)}
          >
            <Text style={styles.optionText}>{label}</Text>
          </Pressable>
        ))}

        <Text style={[styles.title, { marginTop: 8 }]}>Simulcast Layer Preference</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {(["h", "l"] as const).map((rid) => (
            <Pressable
              key={rid}
              style={[styles.option, { flex: 1 }, preferredRid === rid && styles.optionActive]}
              onPress={() => setPreferredRid(rid)}
            >
              <Text style={styles.optionText}>{rid === "h" ? "High (540p)" : "Low (360p)"}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Pressable style={styles.logoutBtn} onPress={() => void handleLogout()}>
        <Text style={styles.logoutText}>Sign Out</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: SPACING.lg, gap: SPACING.md },
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: SPACING.lg, gap: 8 },
  title: { color: COLORS.textPrimary, fontSize: 15, fontWeight: "700" },
  meta: { color: COLORS.textSecondary, fontSize: 13 },
  input: { backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.sm, paddingHorizontal: 12, paddingVertical: 10 },
  option: { padding: 10, borderRadius: RADII.sm, backgroundColor: COLORS.bg, borderWidth: 1, borderColor: COLORS.border },
  optionActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  optionText: { color: COLORS.textPrimary, fontSize: 12, fontWeight: "600" },
  logoutBtn: { backgroundColor: COLORS.danger, padding: 14, borderRadius: RADII.md, alignItems: "center" },
  logoutText: { color: "#ffffff", fontWeight: "800", fontSize: 15 },
});
