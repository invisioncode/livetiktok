import { router } from "expo-router";
import { useState } from "react";
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useAuth } from "../../src/context/AuthContext";
import { COLORS, RADII, SPACING } from "../../src/theme/tokens";

export default function RegisterScreen() {
  const { register } = useAuth();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = username.trim().length >= 3 && email.includes("@") && displayName.trim().length > 0 && password.length >= 8;

  const handleSubmit = async () => {
    try {
      setBusy(true);
      setError(null);
      await register({
        username: username.trim(),
        email: email.trim(),
        displayName: displayName.trim(),
        password,
      });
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
        {error && <Text style={styles.errorBox}>{error}</Text>}
        <View style={styles.card}>
          <Text style={styles.title}>Create Your Account</Text>
          <TextInput
            style={styles.input}
            value={username}
            onChangeText={setUsername}
            placeholder="Unique username (min 3 chars)"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
          />
          <TextInput
            style={styles.input}
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="Display name"
            placeholderTextColor={COLORS.textMuted}
          />
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="Email address"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="Password (min 8 chars)"
            placeholderTextColor={COLORS.textMuted}
            secureTextEntry
          />
          <Pressable
            style={[styles.primaryBtn, (!canSubmit || busy) && styles.disabled]}
            disabled={!canSubmit || busy}
            onPress={() => void handleSubmit()}
          >
            <Text style={styles.btnText}>{busy ? "Creating..." : "Create Account"}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.lg, gap: SPACING.md },
  errorBox: { backgroundColor: "rgba(239, 68, 68, 0.18)", color: "#fca5a5", padding: SPACING.sm, borderRadius: RADII.sm },
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: SPACING.lg, gap: SPACING.sm },
  title: { color: COLORS.textPrimary, fontSize: 18, fontWeight: "700" },
  input: { backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.sm, paddingHorizontal: 12, paddingVertical: 10 },
  primaryBtn: { backgroundColor: COLORS.primary, padding: 12, borderRadius: RADII.sm, alignItems: "center", marginTop: 4 },
  disabled: { opacity: 0.45 },
  btnText: { color: "#ffffff", fontWeight: "700" },
});
