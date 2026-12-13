import type { AudienceSubscriptionPolicy, RoomCategory } from "@tiktok-live/shared-types";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useAuth } from "../../src/context/AuthContext";
import { ensureStageMediaPermissions } from "../../src/media/native-webrtc-engine";
import { usePreview } from "../../src/preview/PreviewContext";
import { mobileApi } from "../../src/services/api";
import { COLORS, RADII, SPACING } from "../../src/theme/tokens";

const CATEGORIES: RoomCategory[] = ["chat", "music", "gaming", "talk", "creative", "other"];

export default function CreateLiveScreen() {
  const { apiBaseUrl, accessToken, defaultPolicy } = useAuth();
  const { demoMode, createDemoRoom } = usePreview();
  const [title, setTitle] = useState("My Multi-Guest Live");
  const [category, setCategory] = useState<RoomCategory>("chat");
  const [stageCapacity, setStageCapacity] = useState(6);
  const [policy, setPolicy] = useState<AudienceSubscriptionPolicy>(defaultPolicy);
  const [cameraOn, setCameraOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [permState, setPermState] = useState<string>("Not checked yet");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCheckPermissions = async () => {
    if (demoMode) {
      setPermState("Camera: Granted (Demo Preview Sim) | Mic: Granted (Demo Preview Sim)");
      return;
    }
    try {
      const res = await ensureStageMediaPermissions();
      setPermState(
        `Camera: ${res.cameraGranted ? "Granted" : "Denied"} | Mic: ${res.micGranted ? "Granted" : "Denied"}`,
      );
    } catch (err) {
      setPermState(err instanceof Error ? err.message : String(err));
    }
  };

  const handleGoLive = async () => {
    if (!title.trim()) return;
    if (demoMode) {
      const created = createDemoRoom({
        title: title.trim(),
        category,
        stageCapacity,
        audienceSubscriptionPolicy: policy,
      });
      router.push({
        pathname: "/room/[roomId]",
        params: {
          roomId: created.room_id,
          roomToken: "demo-preview-token",
          role: "HOST",
          autoPublish: "1",
          initialAudioMuted: micOn ? "0" : "1",
          initialVideoMuted: cameraOn ? "0" : "1",
        },
      });
      return;
    }
    if (!accessToken) return;
    try {
      setBusy(true);
      setError(null);
      const perms = await ensureStageMediaPermissions();
      if (!perms.cameraGranted || !perms.micGranted) {
        throw new Error("Camera and microphone permissions must be granted before going live");
      }

      const created = await mobileApi.createRoom(apiBaseUrl, accessToken, {
        title: title.trim(),
        category,
        stageCapacity,
        audienceSubscriptionPolicy: policy,
      });

      router.push({
        pathname: "/room/[roomId]",
        params: {
          roomId: created.room.room_id,
          roomToken: created.roomToken,
          role: "HOST",
          autoPublish: "1",
          initialAudioMuted: micOn ? "0" : "1",
          initialVideoMuted: cameraOn ? "0" : "1",
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Prepare Livestream</Text>
      <Text style={styles.sub}>Room stays INITIALIZING until your real SFU stage tracks connect.</Text>

      {error && <Text style={styles.errorBox}>{error}</Text>}

      <View style={styles.card}>
        <Text style={styles.label}>Livestream Title</Text>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder="What are we talking about?"
          placeholderTextColor={COLORS.textMuted}
        />

        <Text style={styles.label}>Category</Text>
        <View style={styles.rowWrap}>
          {CATEGORIES.map((c) => (
            <Pressable
              key={c}
              style={[styles.chip, category === c && styles.chipActive]}
              onPress={() => setCategory(c)}
            >
              <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{c}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Stage Capacity (Host + Guests): {stageCapacity}</Text>
        <View style={styles.rowWrap}>
          {[2, 4, 6].map((cap) => (
            <Pressable
              key={cap}
              style={[styles.chip, stageCapacity === cap && styles.chipActive]}
              onPress={() => setStageCapacity(cap)}
            >
              <Text style={[styles.chipText, stageCapacity === cap && styles.chipTextActive]}>
                1 Host + {cap - 1} Guests ({cap})
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Viewer Subscription Policy</Text>
        <View style={styles.rowWrap}>
          {(
            [
              ["HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO", "Host + Active Speaker Video (Default)"],
              ["ALL_STAGE_VIDEO", "All Stage Video"],
              ["AUDIO_ONLY", "Audio Only"],
            ] as const
          ).map(([val, lbl]) => (
            <Pressable
              key={val}
              style={[styles.chip, policy === val && styles.chipActive]}
              onPress={() => setPolicy(val)}
            >
              <Text style={[styles.chipText, policy === val && styles.chipTextActive]}>{lbl}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.toggleRow}>
          <Text style={styles.toggleLabel}>Start with Camera On</Text>
          <Switch value={cameraOn} onValueChange={setCameraOn} />
        </View>
        <View style={styles.toggleRow}>
          <Text style={styles.toggleLabel}>Start with Microphone On</Text>
          <Switch value={micOn} onValueChange={setMicOn} />
        </View>
        <Pressable style={styles.secondaryBtn} onPress={() => void handleCheckPermissions()}>
          <Text style={styles.btnText}>Verify Camera & Mic Permissions</Text>
        </Pressable>
        <Text style={styles.permText}>{permState}</Text>
      </View>

      <Pressable
        style={[styles.primaryBtn, (busy || !title.trim()) && styles.disabled]}
        disabled={busy || !title.trim()}
        onPress={() => void handleGoLive()}
      >
        <Text style={styles.primaryText}>{busy ? "Initializing Live Room..." : "Go Live Now"}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: SPACING.lg, gap: SPACING.md },
  heading: { color: COLORS.textPrimary, fontSize: 22, fontWeight: "800" },
  sub: { color: COLORS.textSecondary, fontSize: 12 },
  errorBox: { backgroundColor: "rgba(239,68,68,0.18)", color: "#fca5a5", padding: 10, borderRadius: RADII.sm },
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: SPACING.lg, gap: 10 },
  label: { color: COLORS.textSecondary, fontSize: 12, fontWeight: "700" },
  input: { backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.sm, paddingHorizontal: 12, paddingVertical: 10 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: RADII.sm, backgroundColor: COLORS.bg, borderWidth: 1, borderColor: COLORS.border },
  chipActive: { backgroundColor: COLORS.primarySoft, borderColor: COLORS.primary },
  chipText: { color: COLORS.textSecondary, fontSize: 12 },
  chipTextActive: { color: COLORS.primary, fontWeight: "700" },
  toggleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  toggleLabel: { color: COLORS.textPrimary, fontSize: 14, fontWeight: "600" },
  secondaryBtn: { backgroundColor: COLORS.surfaceElevated, padding: 10, borderRadius: RADII.sm, alignItems: "center", borderWidth: 1, borderColor: COLORS.border },
  btnText: { color: COLORS.textPrimary, fontSize: 13, fontWeight: "600" },
  permText: { color: COLORS.accentCyan, fontSize: 12 },
  primaryBtn: { backgroundColor: COLORS.primary, padding: 14, borderRadius: RADII.md, alignItems: "center" },
  primaryText: { color: "#ffffff", fontSize: 16, fontWeight: "800" },
  disabled: { opacity: 0.45 },
});
