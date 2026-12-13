import type { UserNotificationItem } from "@tiktok-live/shared-types";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../../src/context/AuthContext";
import { usePreview } from "../../src/preview/PreviewContext";
import { mobileApi } from "../../src/services/api";
import { COLORS, RADII, SPACING } from "../../src/theme/tokens";

export default function NotificationsScreen() {
  const { apiBaseUrl, accessToken } = useAuth();
  const { demoMode, demoNotifications, markDemoNotificationRead } = usePreview();
  const [items, setItems] = useState<UserNotificationItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (demoMode) {
      setItems(demoNotifications);
      setRefreshing(false);
      return;
    }
    if (!accessToken) return;
    try {
      const res = await mobileApi.listNotifications(apiBaseUrl, accessToken);
      setItems(res.notifications);
    } catch {
      // Ignore transient error in dev token mode
    } finally {
      setRefreshing(false);
    }
  }, [apiBaseUrl, accessToken, demoMode, demoNotifications]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleOpen = async (item: UserNotificationItem) => {
    if (demoMode) {
      markDemoNotificationRead(item.id);
      if (item.room_id) {
        router.push({
          pathname: "/room/[roomId]",
          params: {
            roomId: item.room_id,
            roomToken: "demo-preview-token",
            role: item.kind === "STAGE_INVITATION" ? "GUEST" : "VIEWER",
            autoPublish: item.kind === "STAGE_INVITATION" ? "1" : "0",
          },
        });
      }
      return;
    }
    if (accessToken && !item.read_at) {
      await mobileApi.markNotificationRead(apiBaseUrl, accessToken, item.id).catch(() => undefined);
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read_at: Date.now() } : n)));
    }
    if (item.room_id && accessToken) {
      try {
        const joined = await mobileApi.joinRoom(apiBaseUrl, accessToken, item.room_id);
        router.push({
          pathname: "/room/[roomId]",
          params: { roomId: joined.room.room_id, roomToken: joined.roomToken, role: joined.role },
        });
      } catch {
        // Room may have ended
      }
    }
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={COLORS.primary}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
          />
        }
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No Notifications</Text>
            <Text style={styles.emptySub}>Stage invitations, approvals, and moderation notices appear here.</Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={[styles.card, !item.read_at && styles.unread]}
            onPress={() => void handleOpen(item)}
          >
            <View style={styles.header}>
              <Text style={styles.kind}>{item.kind}</Text>
              <Text style={styles.time}>{new Date(item.created_at).toLocaleTimeString()}</Text>
            </View>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.body}>{item.body}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  list: { padding: SPACING.md, gap: SPACING.sm },
  card: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: SPACING.md, gap: 4 },
  unread: { borderColor: COLORS.primary },
  header: { flexDirection: "row", justifyContent: "space-between" },
  kind: { color: COLORS.accentCyan, fontSize: 10, fontWeight: "700" },
  time: { color: COLORS.textMuted, fontSize: 10 },
  title: { color: COLORS.textPrimary, fontSize: 15, fontWeight: "700" },
  body: { color: COLORS.textSecondary, fontSize: 13 },
  empty: { padding: SPACING.xl, alignItems: "center", gap: 6 },
  emptyTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: "700" },
  emptySub: { color: COLORS.textSecondary, fontSize: 12, textAlign: "center" },
});
