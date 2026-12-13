import { Link, router } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useAuth } from "../../src/context/AuthContext";
import { usePreview } from "../../src/preview/PreviewContext";
import { COLORS, RADII, SPACING } from "../../src/theme/tokens";

export default function LoginScreen() {
  const { allowDevAuth, apiBaseUrl, apiUrlError, envMode, setApiBaseUrl, login, devQuickSignIn } = useAuth();
  const { previewAllowed, demoMode, setDemoMode, updateDemoUser, demoUser } = usePreview();
  const [identifier, setIdentifier] = useState(demoMode ? demoUser.username : "");
  const [password, setPassword] = useState(demoMode ? "DemoPass#123" : "");
  const [devUserId, setDevUserId] = useState(`tester-${Math.floor(Math.random() * 900 + 100)}`);
  const [urlDraft, setUrlDraft] = useState(apiBaseUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    try {
      setBusy(true);
      setError(null);
      await login(identifier.trim(), password);
      router.replace("/(tabs)");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDevSignIn = async () => {
    try {
      setBusy(true);
      setError(null);
      await devQuickSignIn(devUserId.trim() || "dev-tester", `Tester ${devUserId}`);
      router.replace("/(tabs)");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.brand}>LiveTikTok</Text>
        <Text style={styles.tagline}>1-Host + 5-Guest Interactive Stage</Text>

        {Platform.OS === "web" && (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              {demoMode
                ? "MOCK MODE active — Demo preview works offline without Cloudflare API."
                : "Web preview mode — native mobile camera & audio routing run in Expo Development Builds."}
            </Text>
          </View>
        )}

        {!demoMode && (apiUrlError || error) && <Text style={styles.errorBox}>{apiUrlError ?? error}</Text>}
        {demoMode && error && <Text style={styles.errorBox}>{error}</Text>}

        {previewAllowed && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {demoMode ? "Demo Preview Mode (Offline UI)" : "UI Demo Mode Available"}
            </Text>
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => {
                setDemoMode(true);
                updateDemoUser({ displayName: demoUser.display_name });
                router.replace("/(tabs)");
              }}
            >
              <Text style={styles.btnText}>Continue as Demo Creator (@{demoUser.username})</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Sign In ({demoMode ? "MOCK" : envMode})</Text>
          <TextInput
            style={styles.input}
            value={identifier}
            onChangeText={setIdentifier}
            placeholder="Username or email"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
          />
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            placeholderTextColor={COLORS.textMuted}
            secureTextEntry
          />
          <Pressable
            style={[
              styles.primaryBtn,
              (busy || (!demoMode && Boolean(apiUrlError)) || !identifier || !password) && styles.disabled,
            ]}
            disabled={busy || (!demoMode && Boolean(apiUrlError)) || !identifier || !password}
            onPress={() => void handleLogin()}
          >
            <Text style={styles.btnText}>{busy ? "Signing in..." : "Sign In"}</Text>
          </Pressable>

          <Link href="/(auth)/register" asChild>
            <Pressable style={styles.linkBtn}>
              <Text style={styles.linkText}>New here? Create an account</Text>
            </Pressable>
          </Link>
        </View>

        {allowDevAuth && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Backend Endpoint & Local Dev Helper</Text>
            <TextInput
              style={styles.input}
              value={urlDraft}
              onChangeText={(next) => {
                setUrlDraft(next);
                void setApiBaseUrl(next);
              }}
              placeholder="http://localhost:8787"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
            />
            <TextInput
              style={styles.input}
              value={devUserId}
              onChangeText={setDevUserId}
              placeholder="Dev user ID (local dev API only)"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
            />
            <Pressable
              style={[styles.secondaryBtn, busy && styles.disabled]}
              disabled={busy}
              onPress={() => void handleDevSignIn()}
            >
              <Text style={styles.btnText}>Dev Quick Sign-In (/api/v1/dev/token)</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.lg, gap: SPACING.md, justifyContent: "center", flexGrow: 1 },
  brand: { color: COLORS.textPrimary, fontSize: 28, fontWeight: "800", textAlign: "center" },
  tagline: { color: COLORS.textSecondary, fontSize: 13, textAlign: "center", marginBottom: 6 },
  notice: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    padding: SPACING.sm,
  },
  noticeText: { color: COLORS.accentCyan, fontSize: 11, textAlign: "center" },
  errorBox: {
    backgroundColor: "rgba(239, 68, 68, 0.18)",
    color: "#fca5a5",
    padding: SPACING.sm,
    borderRadius: RADII.sm,
    fontSize: 12,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  cardTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: "700" },
  input: {
    backgroundColor: COLORS.bg,
    color: COLORS.textPrimary,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  primaryBtn: { backgroundColor: COLORS.primary, padding: 12, borderRadius: RADII.sm, alignItems: "center" },
  secondaryBtn: { backgroundColor: COLORS.accentBlue, padding: 12, borderRadius: RADII.sm, alignItems: "center" },
  disabled: { opacity: 0.45 },
  btnText: { color: "#ffffff", fontWeight: "700", fontSize: 14 },
  linkBtn: { paddingVertical: 8, alignItems: "center" },
  linkText: { color: COLORS.accentCyan, fontSize: 13, fontWeight: "600" },
});
