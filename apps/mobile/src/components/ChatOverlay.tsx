import type { ChatMessage } from "@tiktok-live/shared-types";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS, RADII, SPACING } from "../theme/tokens";

export function ChatOverlay(props: {
  messages: ChatMessage[];
  canModerate: boolean;
  connected: boolean;
  onSend: (body: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onBlockUser: (userId: string, displayName: string) => void;
}) {
  const [text, setText] = useState("");

  const handleSubmit = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    props.onSend(trimmed);
    setText("");
  };

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Live Chat ({props.messages.length})</Text>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {props.messages.length === 0 ? (
          <Text style={styles.empty}>No messages yet. Say hello!</Text>
        ) : (
          props.messages.map((m) => (
            <View key={m.id} style={styles.msgRow}>
              <View style={styles.msgMain}>
                <Text style={styles.msgText}>
                  <Text style={m.role === "HOST" ? styles.hostAuthor : styles.author}>
                    {m.display_name}
                    {m.role !== "VIEWER" ? ` [${m.role}]` : ""}:{" "}
                  </Text>
                  <Text style={m.status === "DELETED" ? styles.deletedText : styles.bodyText}>
                    {m.status === "DELETED" ? "[Message removed by moderator]" : m.body}
                  </Text>
                </Text>
                <Text style={styles.timeText}>{new Date(m.created_at).toLocaleTimeString()}</Text>
              </View>
              {props.canModerate && m.status === "VISIBLE" && (
                <View style={styles.modBtns}>
                  <Pressable style={styles.modBtn} onPress={() => props.onDeleteMessage(m.id)}>
                    <Text style={styles.modBtnText}>Del</Text>
                  </Pressable>
                  {m.role !== "HOST" && (
                    <Pressable
                      style={styles.modBlockBtn}
                      onPress={() => props.onBlockUser(m.user_id, m.display_name)}
                    >
                      <Text style={styles.modBtnText}>Ban</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          ))
        )}
      </ScrollView>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder={props.connected ? "Send a message..." : "Chat reconnecting..."}
          placeholderTextColor={COLORS.textMuted}
          editable={props.connected}
          onSubmitEditing={handleSubmit}
        />
        <Pressable
          style={[styles.sendBtn, (!props.connected || !text.trim()) && styles.disabled]}
          disabled={!props.connected || !text.trim()}
          onPress={handleSubmit}
        >
          <Text style={styles.sendText}>Send</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  heading: { color: COLORS.textSecondary, fontSize: 12, fontWeight: "700" },
  scroll: { maxHeight: 150 },
  scrollContent: { gap: 6 },
  empty: { color: COLORS.textMuted, fontSize: 12 },
  msgRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 6 },
  msgMain: { flex: 1 },
  msgText: { fontSize: 13, lineHeight: 18 },
  hostAuthor: { color: COLORS.primary, fontWeight: "700" },
  author: { color: COLORS.accentCyan, fontWeight: "600" },
  bodyText: { color: COLORS.textPrimary },
  deletedText: { color: COLORS.textMuted, fontStyle: "italic" },
  timeText: { color: COLORS.textMuted, fontSize: 10 },
  modBtns: { flexDirection: "row", gap: 4 },
  modBtn: { backgroundColor: COLORS.surfaceElevated, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  modBlockBtn: { backgroundColor: "rgba(239, 68, 68, 0.25)", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  modBtnText: { color: COLORS.textPrimary, fontSize: 10, fontWeight: "600" },
  inputRow: { flexDirection: "row", gap: SPACING.sm },
  input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    color: COLORS.textPrimary,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
  },
  sendBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    justifyContent: "center",
    borderRadius: RADII.sm,
  },
  disabled: { opacity: 0.45 },
  sendText: { color: "#ffffff", fontWeight: "700", fontSize: 13 },
});
