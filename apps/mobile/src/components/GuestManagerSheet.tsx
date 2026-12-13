import type { RoomRole, RoomStateSnapshot } from "@tiktok-live/shared-types";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS, RADII, SPACING } from "../theme/tokens";

export function GuestManagerSheet(props: {
  visible: boolean;
  snapshot: RoomStateSnapshot | null;
  currentUserId: string;
  role: RoomRole;
  onClose: () => void;
  onInviteUser: (targetUserId: string) => void;
  onReviewRequest: (requestId: string, approve: boolean) => void;
  onMuteGuest: (targetUserId: string, audioMuted: boolean, videoMuted: boolean) => void;
  onRemoveGuest: (targetUserId: string) => void;
  onAssignRole: (targetUserId: string, role: "CO_HOST" | "MODERATOR" | "GUEST" | "VIEWER") => void;
}) {
  const [inviteId, setInviteId] = useState("");
  const isHost = props.role === "HOST";
  const canStageManage = props.role === "HOST" || props.role === "CO_HOST";
  const canMute = canStageManage || props.role === "MODERATOR";

  return (
    <Modal visible={props.visible} animationType="slide" transparent onRequestClose={props.onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>
              Stage & Audience ({props.snapshot?.stage_members.length ?? 0}/
              {props.snapshot?.stage_capacity ?? 6})
            </Text>
            <Pressable style={styles.closeBtn} onPress={props.onClose}>
              <Text style={styles.closeText}>Done</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.content}>
            {canStageManage && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Invite User to Stage</Text>
                <View style={styles.inviteRow}>
                  <TextInput
                    style={styles.input}
                    value={inviteId}
                    onChangeText={setInviteId}
                    placeholder="Enter user ID"
                    placeholderTextColor={COLORS.textMuted}
                  />
                  <Pressable
                    style={[styles.primaryBtn, !inviteId.trim() && styles.disabled]}
                    disabled={!inviteId.trim()}
                    onPress={() => {
                      props.onInviteUser(inviteId.trim());
                      setInviteId("");
                    }}
                  >
                    <Text style={styles.btnText}>Invite</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {canStageManage && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  Pending Stage Requests ({props.snapshot?.pending_guest_requests.length ?? 0})
                </Text>
                {(props.snapshot?.pending_guest_requests ?? []).length === 0 ? (
                  <Text style={styles.empty}>No pending join requests</Text>
                ) : (
                  props.snapshot!.pending_guest_requests.map((req) => (
                    <View key={req.id} style={styles.rowCard}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowName}>{req.display_name}</Text>
                        <Text style={styles.rowSub}>{req.user_id}</Text>
                      </View>
                      <Pressable
                        style={styles.approveBtn}
                        onPress={() => props.onReviewRequest(req.id, true)}
                      >
                        <Text style={styles.btnText}>Approve</Text>
                      </Pressable>
                      <Pressable
                        style={styles.rejectBtn}
                        onPress={() => props.onReviewRequest(req.id, false)}
                      >
                        <Text style={styles.btnText}>Reject</Text>
                      </Pressable>
                    </View>
                  ))
                )}
              </View>
            )}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>On Stage</Text>
              {(props.snapshot?.stage_members ?? []).map((m) => (
                <View key={m.user_id} style={styles.rowCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowName}>
                      #{m.slot_index} {m.display_name} ({m.role})
                    </Text>
                    <Text style={styles.rowSub}>
                      {m.state} · Mic {m.audio_muted || m.host_muted_audio ? "Off" : "On"} · Cam{" "}
                      {m.video_muted || m.host_muted_video ? "Off" : "On"}
                    </Text>
                  </View>
                  {m.user_id !== props.currentUserId && m.role !== "HOST" && (
                    <View style={styles.actionGroup}>
                      {canMute && (
                        <Pressable
                          style={styles.smallBtn}
                          onPress={() =>
                            props.onMuteGuest(m.user_id, !m.host_muted_audio, m.host_muted_video)
                          }
                        >
                          <Text style={styles.btnText}>
                            {m.host_muted_audio ? "Unmute" : "Mute"}
                          </Text>
                        </Pressable>
                      )}
                      {isHost && (
                        <Pressable
                          style={styles.smallBtn}
                          onPress={() =>
                            props.onAssignRole(
                              m.user_id,
                              m.role === "CO_HOST" ? "GUEST" : "CO_HOST",
                            )
                          }
                        >
                          <Text style={styles.btnText}>
                            {m.role === "CO_HOST" ? "Demote" : "Co-Host"}
                          </Text>
                        </Pressable>
                      )}
                      {canStageManage && (
                        <Pressable
                          style={styles.rejectBtn}
                          onPress={() => props.onRemoveGuest(m.user_id)}
                        >
                          <Text style={styles.btnText}>Remove</Text>
                        </Pressable>
                      )}
                    </View>
                  )}
                </View>
              ))}
            </View>

            {canStageManage && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  Connected Viewers ({props.snapshot?.audience_presence.length ?? 0})
                </Text>
                {(props.snapshot?.audience_presence ?? []).map((v) => (
                  <View key={v.user_id} style={styles.rowCard}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowName}>{v.display_name}</Text>
                      <Text style={styles.rowSub}>{v.user_id}</Text>
                    </View>
                    <Pressable style={styles.smallBtn} onPress={() => props.onInviteUser(v.user_id)}>
                      <Text style={styles.btnText}>Invite</Text>
                    </Pressable>
                    {isHost && (
                      <Pressable
                        style={styles.smallBtn}
                        onPress={() => props.onAssignRole(v.user_id, "MODERATOR")}
                      >
                        <Text style={styles.btnText}>Make Mod</Text>
                      </Pressable>
                    )}
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    maxHeight: "82%",
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: SPACING.lg,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  title: { color: COLORS.textPrimary, fontSize: 16, fontWeight: "700" },
  closeBtn: { paddingHorizontal: 10, paddingVertical: 4 },
  closeText: { color: COLORS.accentCyan, fontWeight: "700" },
  content: { padding: SPACING.lg, gap: SPACING.lg },
  section: { gap: SPACING.sm },
  sectionTitle: { color: COLORS.textSecondary, fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  inviteRow: { flexDirection: "row", gap: SPACING.sm },
  input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    color: COLORS.textPrimary,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surfaceElevated,
    padding: SPACING.md,
    borderRadius: RADII.sm,
    gap: 8,
  },
  rowName: { color: COLORS.textPrimary, fontSize: 14, fontWeight: "600" },
  rowSub: { color: COLORS.textSecondary, fontSize: 11 },
  actionGroup: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  primaryBtn: { backgroundColor: COLORS.primary, paddingHorizontal: 14, justifyContent: "center", borderRadius: RADII.sm },
  approveBtn: { backgroundColor: COLORS.success, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  rejectBtn: { backgroundColor: COLORS.danger, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  smallBtn: { backgroundColor: COLORS.accentBlue, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  disabled: { opacity: 0.45 },
  btnText: { color: "#ffffff", fontSize: 12, fontWeight: "700" },
  empty: { color: COLORS.textMuted, fontSize: 12 },
});
