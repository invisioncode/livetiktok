import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useAuth } from "../../src/context/AuthContext";
import { usePreview } from "../../src/preview/PreviewContext";
import { COLORS, RADII, SPACING } from "../../src/theme/tokens";

export default function ProfileScreen() {
  const { user, updateProfile } = useAuth();
  const { demoMode } = usePreview();
  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDisplayName(user?.display_name ?? "");
    setBio(user?.bio ?? "");
  }, [user?.user_id, user?.display_name, user?.bio]);

  const handleSave = async () => {
    try {
      setBusy(true);
      setStatus(null);
      await updateProfile({ displayName: displayName.trim(), bio: bio.trim() });
      setStatus(demoMode ? "Profile saved (Demo Mode in-memory)" : "Profile saved to D1");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(user?.display_name ?? "U").slice(0, 1).toUpperCase()}</Text>
        </View>
        <Text style={styles.name}>{user?.display_name}</Text>
        <Text style={styles.handle}>@{user?.username} · {user?.user_id}</Text>
        <View style={styles.statusBadge}>
          <Text style={styles.statusText}>
            Account: {user?.account_status ?? "ACTIVE"} ({user?.system_role ?? "USER"})
          </Text>
        </View>
      </View>

      {status && <Text style={styles.notice}>{status}</Text>}

      <View style={styles.card}>
        <Text style={styles.label}>Display Name</Text>
        <TextInput
          style={styles.input}
          value={displayName}
          onChangeText={setDisplayName}
          placeholderTextColor={COLORS.textMuted}
        />
        <Text style={styles.label}>Bio</Text>
        <TextInput
          style={[styles.input, { minHeight: 72 }]}
          value={bio}
          onChangeText={setBio}
          multiline
          placeholder="Tell viewers what you stream..."
          placeholderTextColor={COLORS.textMuted}
        />
        <Pressable style={styles.primaryBtn} disabled={busy} onPress={() => void handleSave()}>
          <Text style={styles.btnText}>{busy ? "Saving..." : "Save Profile"}</Text>
        </Pressable>
      </View>

      <Pressable style={styles.secondaryBtn} onPress={() => router.push("/settings")}>
        <Text style={styles.btnText}>Open Settings & Account</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: SPACING.lg, gap: SPACING.md },
  headerCard: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: SPACING.lg, alignItems: "center", gap: 6 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: COLORS.primarySoft, borderWidth: 2, borderColor: COLORS.primary, alignItems: "center", justifyContent: "center" },
  avatarText: { color: COLORS.primary, fontSize: 26, fontWeight: "800" },
  name: { color: COLORS.textPrimary, fontSize: 20, fontWeight: "700" },
  handle: { color: COLORS.textSecondary, fontSize: 12 },
  statusBadge: { backgroundColor: "rgba(16, 185, 129, 0.16)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADII.full },
  statusText: { color: COLORS.success, fontSize: 11, fontWeight: "700" },
  notice: { color: COLORS.accentCyan, backgroundColor: COLORS.surfaceElevated, padding: 10, borderRadius: RADII.sm, fontSize: 12 },
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: SPACING.lg, gap: 8 },
  label: { color: COLORS.textSecondary, fontSize: 12, fontWeight: "700" },
  input: { backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.sm, paddingHorizontal: 12, paddingVertical: 10 },
  primaryBtn: { backgroundColor: COLORS.primary, padding: 12, borderRadius: RADII.sm, alignItems: "center", marginTop: 4 },
  secondaryBtn: { backgroundColor: COLORS.surfaceElevated, borderWidth: 1, borderColor: COLORS.border, padding: 12, borderRadius: RADII.sm, alignItems: "center" },
  btnText: { color: "#ffffff", fontWeight: "700" },
});
