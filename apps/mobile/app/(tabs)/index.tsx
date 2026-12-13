import type { LiveRoomListing, RoomCategory } from "@tiktok-live/shared-types";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "../../src/context/AuthContext";
import { usePreview } from "../../src/preview/PreviewContext";
import { mobileApi } from "../../src/services/api";
import { COLORS, RADII, SPACING } from "../../src/theme/tokens";

const CATEGORIES: Array<{ id: "all" | RoomCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "chat", label: "Chat" },
  { id: "music", label: "Music" },
  { id: "gaming", label: "Gaming" },
  { id: "talk", label: "Talk" },
  { id: "creative", label: "Creative" },
];

export default function DiscoveryFeedScreen() {
  const { apiBaseUrl, accessToken, user } = useAuth();
  const { demoMode, demoRooms } = usePreview();
  const [rooms, setRooms] = useState<LiveRoomListing[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | RoomCategory>("all");
  const [manualRoomId, setManualRoomId] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    try {
      setError(null);
      if (demoMode) {
        const needle = query.trim().toLowerCase();
        const filtered = demoRooms.filter((r) => {
          if (category !== "all" && r.category !== category) return false;
          if (!needle) return true;
          return (
            r.title.toLowerCase().includes(needle) ||
            r.host_display_name.toLowerCase().includes(needle) ||
            r.host_username.toLowerCase().includes(needle)
          );
        });
        setRooms(filtered);
        return;
      }
      const res = await mobileApi.listLiveRooms(apiBaseUrl, {
        q: query.trim() || undefined,
        category,
        limit: 30,
      });
      setRooms(res.rooms);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiBaseUrl, query, category, demoMode, demoRooms]);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  const joinByRoomId = async (targetRoomId: string) => {
    if (!user) return;
    if (demoMode) {
      const cleanId = targetRoomId.trim() || "demo-room-1";
      const found = demoRooms.find((r) => r.room_id === cleanId);
      const role = found?.host_user_id === user.user_id ? "HOST" : "VIEWER";
      router.push({
        pathname: "/room/[roomId]",
        params: {
          roomId: cleanId,
          roomToken: "demo-preview-token",
          role,
          autoPublish: role === "HOST" ? "1" : "0",
        },
      });
      return;
    }
    if (!accessToken) return;
    try {
      setError(null);
      const joined = await mobileApi.joinRoom(apiBaseUrl, accessToken, targetRoomId.trim());
      router.push({
        pathname: "/room/[roomId]",
        params: {
          roomId: joined.room.room_id,
          roomToken: joined.roomToken,
          role: joined.role,
          autoPublish: joined.role === "HOST" ? "1" : "0",
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.searchBar}>
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search live rooms or hosts..."
          placeholderTextColor={COLORS.textMuted}
          onSubmitEditing={() => void loadRooms()}
        />
        <Pressable style={styles.searchBtn} onPress={() => void loadRooms()}>
          <Text style={styles.btnText}>Search</Text>
        </Pressable>
      </View>

      <View style={styles.catRow}>
        {CATEGORIES.map((c) => (
          <Pressable
            key={c.id}
            style={[styles.catChip, category === c.id && styles.catChipActive]}
            onPress={() => setCategory(c.id)}
          >
            <Text style={[styles.catText, category === c.id && styles.catTextActive]}>
              {c.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {demoMode && (
        <View style={{ backgroundColor: "rgba(180, 83, 9, 0.22)", borderWidth: 1, borderColor: "#f59e0b", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 }}>
          <Text style={{ color: "#fcd34d", fontSize: 11, fontWeight: "700" }}>
            MOCK DATA · Demo Live Rooms (no Cloudflare API required)
          </Text>
        </View>
      )}
      {error && <Text style={styles.errorText}>{error}</Text>}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={rooms}
          keyExtractor={(item) => item.room_id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={COLORS.primary}
              onRefresh={() => {
                setRefreshing(true);
                void loadRooms();
              }}
            />
          }
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No Live Rooms Active Right Now</Text>
              <Text style={styles.emptySub}>
                Discovery only displays verified LIVE rooms. Tap "Go Live" to start broadcasting or join a room ID below.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable style={styles.roomCard} onPress={() => void joinByRoomId(item.room_id)}>
              <View style={styles.roomHeader}>
                <View style={styles.liveBadge}>
                  <Text style={styles.liveBadgeText}>{item.room_status}</Text>
                </View>
                <Text style={styles.categoryTag}>{item.category.toUpperCase()}</Text>
                <Text style={styles.metrics}>
                  {item.viewer_count} viewers · {item.stage_count}/{item.stage_capacity} on stage
                </Text>
              </View>
              <Text style={styles.roomTitle}>{item.title}</Text>
              <View style={styles.hostRow}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{item.host_display_name.slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.hostName}>{item.host_display_name}</Text>
                  <Text style={styles.hostHandle}>@{item.host_username}</Text>
                </View>
                <View style={styles.watchPill}>
                  <Text style={styles.watchPillText}>Watch</Text>
                </View>
              </View>
            </Pressable>
          )}
          ListFooterComponent={
            <View style={styles.directJoinCard}>
              <Text style={styles.directLabel}>Direct Join by Room ID</Text>
              <View style={styles.searchBar}>
                <TextInput
                  style={styles.searchInput}
                  value={manualRoomId}
                  onChangeText={setManualRoomId}
                  placeholder="Paste room UUID"
                  placeholderTextColor={COLORS.textMuted}
                  autoCapitalize="none"
                />
                <Pressable
                  style={[styles.joinBtn, !manualRoomId.trim() && styles.disabled]}
                  disabled={!manualRoomId.trim()}
                  onPress={() => void joinByRoomId(manualRoomId)}
                >
                  <Text style={styles.btnText}>Join</Text>
                </Pressable>
              </View>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg, padding: SPACING.md, gap: SPACING.sm },
  searchBar: { flexDirection: "row", gap: SPACING.sm },
  searchInput: {
    flex: 1,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  searchBtn: { backgroundColor: COLORS.surfaceElevated, paddingHorizontal: 14, justifyContent: "center", borderRadius: RADII.sm, borderWidth: 1, borderColor: COLORS.border },
  joinBtn: { backgroundColor: COLORS.accentBlue, paddingHorizontal: 16, justifyContent: "center", borderRadius: RADII.sm },
  btnText: { color: "#ffffff", fontWeight: "700", fontSize: 13 },
  catRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  catChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: RADII.full, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  catChipActive: { backgroundColor: COLORS.primarySoft, borderColor: COLORS.primary },
  catText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: "600" },
  catTextActive: { color: COLORS.primary },
  errorText: { color: "#fca5a5", backgroundColor: "rgba(239,68,68,0.18)", padding: 8, borderRadius: 8, fontSize: 12 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  listContent: { gap: SPACING.md, paddingBottom: 24 },
  emptyCard: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: SPACING.xl, alignItems: "center", gap: 6 },
  emptyTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: "700" },
  emptySub: { color: COLORS.textSecondary, fontSize: 12, textAlign: "center", lineHeight: 18 },
  roomCard: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: SPACING.md, gap: 8 },
  roomHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  liveBadge: { backgroundColor: COLORS.primary, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4 },
  liveBadgeText: { color: "#ffffff", fontSize: 10, fontWeight: "800" },
  categoryTag: { color: COLORS.accentCyan, fontSize: 11, fontWeight: "700" },
  metrics: { color: COLORS.textSecondary, fontSize: 11, marginLeft: "auto" },
  roomTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: "700" },
  hostRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: COLORS.primarySoft, alignItems: "center", justifyContent: "center" },
  avatarText: { color: COLORS.primary, fontWeight: "800" },
  hostName: { color: COLORS.textPrimary, fontSize: 13, fontWeight: "600" },
  hostHandle: { color: COLORS.textMuted, fontSize: 11 },
  watchPill: { backgroundColor: COLORS.primary, paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADII.full },
  watchPillText: { color: "#ffffff", fontSize: 12, fontWeight: "700" },
  directJoinCard: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: SPACING.md, gap: 8 },
  directLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: "600" },
  disabled: { opacity: 0.45 },
});
