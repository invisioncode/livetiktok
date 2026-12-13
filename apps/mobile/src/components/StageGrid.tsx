import type { StageMember } from "@tiktok-live/shared-types";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import type { NativeRemoteStreamEntry } from "../media/native-webrtc-engine";
import { COLORS, RADII, SPACING } from "../theme/tokens";
import { VideoSurface } from "./VideoSurface";

const MOCK_CAM_BACKDROPS = ["#1b2238", "#271b38", "#162d30", "#2f1e26", "#1d2a3d", "#242438"];

export type StageLayoutMode = "spotlight" | "grid";

export function StageGrid(props: {
  stageMembers: StageMember[];
  currentUserId: string;
  activeSpeakerUserId: string | null;
  layoutMode: StageLayoutMode;
  localStream: { url: string; webStream?: unknown } | null;
  remoteStreams: NativeRemoteStreamEntry[];
  canModerate: boolean;
  demoMode?: boolean;
  onSelectSpotlight?: (userId: string) => void;
}) {
  const activeMembers = props.stageMembers.filter((m) => m.state !== "DEMOTING");

  if (activeMembers.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyTitle}>Stage Initializing</Text>
        <Text style={styles.emptySub}>Waiting for host media stream...</Text>
      </View>
    );
  }

  return (
    <View style={styles.grid}>
      {activeMembers.map((member, index) => {
        const isSelf = member.user_id === props.currentUserId;
        const isSpeaker =
          props.activeSpeakerUserId === member.user_id ||
          (!props.activeSpeakerUserId && member.role === "HOST");
        const remoteVideo = !isSelf
          ? props.remoteStreams.find(
              (s) => s.kind === "video" && s.publisherUserId === member.user_id,
            ) ?? (index === 0 && member.role === "HOST" ? props.remoteStreams.find((s) => s.kind === "video") : undefined)
          : undefined;

        const streamToRender = isSelf ? props.localStream : remoteVideo ? { url: remoteVideo.streamUrl, webStream: remoteVideo.webStream } : null;
        const isVideoOff = member.video_muted || member.host_muted_video;
        const isAudioOff = member.audio_muted || member.host_muted_audio;
        const isSpotlightHero = props.layoutMode === "spotlight" && isSpeaker;

        return (
          <Pressable
            key={member.user_id}
            style={[
              styles.tile,
              isSpotlightHero ? styles.tileHero : styles.tileCompact,
              isSpeaker && styles.tileSpeakerBorder,
            ]}
            onPress={() => props.canModerate && props.onSelectSpotlight?.(member.user_id)}
          >
            {streamToRender && !isVideoOff ? (
              <VideoSurface
                streamUrl={streamToRender.url}
                webStream={streamToRender.webStream}
                style={styles.video}
                mirror={isSelf}
              />
            ) : props.demoMode && Platform.OS === "web" && !isVideoOff ? (
              <View
                style={[
                  styles.avatarFallback,
                  { backgroundColor: MOCK_CAM_BACKDROPS[index % MOCK_CAM_BACKDROPS.length] },
                ]}
              >
                <View style={styles.mockCamTag}>
                  <Text style={styles.mockCamTagText}>MOCK CAM · 540p</Text>
                </View>
                <View style={styles.avatarCircle}>
                  <Text style={styles.avatarInitial}>
                    {member.display_name.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.camOffLabel}>
                  {isSelf ? "Local Preview Sim" : "Simulated Stage Feed"}
                </Text>
              </View>
            ) : (
              <View style={styles.avatarFallback}>
                <View style={styles.avatarCircle}>
                  <Text style={styles.avatarInitial}>
                    {member.display_name.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.camOffLabel}>
                  {isVideoOff ? "Camera Off" : member.state === "PROMOTING" ? "Connecting..." : "Audio Active"}
                </Text>
              </View>
            )}

            <View style={styles.topRow}>
              <View style={[styles.rolePill, member.role === "HOST" ? styles.hostPill : styles.guestPill]}>
                <Text style={styles.roleText}>
                  {member.role === "HOST" ? "HOST" : member.role === "CO_HOST" ? "CO-HOST" : `G${member.slot_index}`}
                </Text>
              </View>
              {!member.connected && (
                <View style={styles.reconnPill}>
                  <Text style={styles.reconnText}>Reconnecting</Text>
                </View>
              )}
            </View>

            <View style={styles.bottomBar}>
              <Text style={styles.nameText} numberOfLines={1}>
                {member.display_name}
                {isSelf ? " (You)" : ""}
              </Text>
              <View style={styles.badges}>
                <Text style={[styles.badgeChip, isAudioOff ? styles.mutedChip : styles.liveMicChip]}>
                  {isAudioOff ? "MIC OFF" : "MIC"}
                </Text>
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  tile: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: COLORS.border,
    position: "relative",
  },
  tileHero: {
    width: "100%",
    height: 220,
  },
  tileCompact: {
    width: "48.5%",
    height: 156,
  },
  tileSpeakerBorder: {
    borderColor: COLORS.primary,
    borderWidth: 2,
  },
  video: {
    width: "100%",
    height: "100%",
    backgroundColor: "#090a0f",
  },
  avatarFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.surfaceElevated,
    gap: 6,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  mockCamTag: {
    backgroundColor: "rgba(37, 244, 238, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(37, 244, 238, 0.35)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.full,
  },
  mockCamTagText: { color: COLORS.accentCyan, fontSize: 9, fontWeight: "800" },
  avatarInitial: { color: COLORS.textPrimary, fontSize: 20, fontWeight: "700" },
  camOffLabel: { color: COLORS.textSecondary, fontSize: 11 },
  topRow: {
    position: "absolute",
    top: 6,
    left: 6,
    right: 6,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  rolePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  hostPill: { backgroundColor: COLORS.primary },
  guestPill: { backgroundColor: COLORS.overlay },
  roleText: { color: "#ffffff", fontSize: 10, fontWeight: "700" },
  reconnPill: { backgroundColor: COLORS.warning, paddingHorizontal: 6, paddingVertical: 2, borderRadius: RADII.sm },
  reconnText: { color: "#000000", fontSize: 10, fontWeight: "700" },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: COLORS.overlay,
    paddingHorizontal: 8,
    paddingVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
  },
  nameText: { color: COLORS.textPrimary, fontSize: 12, fontWeight: "600", flex: 1 },
  badges: { flexDirection: "row", gap: 4 },
  badgeChip: { fontSize: 9, fontWeight: "700", paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 },
  mutedChip: { backgroundColor: "rgba(239, 68, 68, 0.25)", color: "#fca5a5" },
  liveMicChip: { backgroundColor: "rgba(16, 185, 129, 0.22)", color: "#6ee7b7" },
  emptyBox: {
    height: 180,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  emptyTitle: { color: COLORS.textPrimary, fontSize: 15, fontWeight: "700" },
  emptySub: { color: COLORS.textSecondary, fontSize: 12 },
});
