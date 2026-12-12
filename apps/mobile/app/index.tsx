import type { RoomRole, RoomStateSnapshot } from "@tiktok-live/shared-types";
import { Stack, router } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";

export default function FeasibilityEntryScreen() {
  const [apiBaseUrl, setApiBaseUrl] = useState(
    process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://localhost:8787",
  );
  const [userId, setUserId] = useState(`mobile-${Math.floor(Math.random() * 9000 + 1000)}`);
  const [displayName, setDisplayName] = useState("Mobile Tester");
  const [roomTitle, setRoomTitle] = useState("Mobile Phase 1 Room");
  const [roomId, setRoomId] = useState("");
  const [status, setStatus] = useState("Ready (Expo Development Build)");

  async function fetchDevToken(): Promise<string> {
    const res = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}/api/v1/dev/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, displayName }),
    });
    const data = (await res.json()) as { accessToken?: string; error?: { message: string } };
    if (!res.ok || !data.accessToken) {
      throw new Error(data.error?.message ?? "Failed to fetch dev token");
    }
    return data.accessToken;
  }

  async function handleCreateRoom() {
    try {
      setStatus("Creating room...");
      const accessToken = await fetchDevToken();
      const res = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}/api/v1/rooms`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ title: roomTitle, stageCapacity: 6 }),
      });
      const data = (await res.json()) as {
        room?: RoomStateSnapshot;
        roomToken?: string;
        error?: { message: string };
      };
      if (!res.ok || !data.room || !data.roomToken) {
        throw new Error(data.error?.message ?? "Failed to create room");
      }
      router.push({
        pathname: "/room/[roomId]",
        params: {
          roomId: data.room.room_id,
          apiBaseUrl,
          userId,
          roomToken: data.roomToken,
          role: "HOST",
        },
      });
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleJoinRoom() {
    try {
      if (!roomId.trim()) return;
      setStatus("Joining room...");
      const accessToken = await fetchDevToken();
      const res = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}/api/v1/rooms/${roomId.trim()}/join`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = (await res.json()) as {
        room?: RoomStateSnapshot;
        role?: RoomRole;
        roomToken?: string;
        error?: { message: string };
      };
      if (!res.ok || !data.room || !data.roomToken || !data.role) {
        throw new Error(data.error?.message ?? "Failed to join room");
      }
      router.push({
        pathname: "/room/[roomId]",
        params: {
          roomId: data.room.room_id,
          apiBaseUrl,
          userId,
          roomToken: data.roomToken,
          role: data.role,
        },
      });
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <Stack.Screen options={{ title: "TikTok Live Mobile (Phase 1)" }} />
      {Platform.OS === "web" && (
        <View style={styles.previewBanner}>
          <Text style={styles.previewBannerText}>
            Web UI Preview — Native WebRTC requires Expo Development Build on iOS/Android
          </Text>
        </View>
      )}
      <Text style={styles.title}>Phase 1 Native Media Proof</Text>
      <Text style={styles.subtitle}>{status}</Text>

      <View style={styles.card}>
        <TextInput style={styles.input} value={apiBaseUrl} onChangeText={setApiBaseUrl} placeholder="API Base URL" placeholderTextColor="#64748b" />
        <TextInput style={styles.input} value={userId} onChangeText={setUserId} placeholder="User ID" placeholderTextColor="#64748b" />
        <TextInput style={styles.input} value={displayName} onChangeText={setDisplayName} placeholder="Display Name" placeholderTextColor="#64748b" />
        <TextInput style={styles.input} value={roomTitle} onChangeText={setRoomTitle} placeholder="Room Title" placeholderTextColor="#64748b" />
        <Pressable style={styles.primaryBtn} onPress={() => void handleCreateRoom()}>
          <Text style={styles.btnText}>Create Room (Host)</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <TextInput style={styles.input} value={roomId} onChangeText={setRoomId} placeholder="Existing Room ID" placeholderTextColor="#64748b" />
        <Pressable style={styles.secondaryBtn} onPress={() => void handleJoinRoom()}>
          <Text style={styles.btnText}>Join Room (Viewer by Default)</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: "#0e0f14", gap: 12 },
  title: { color: "#f8fafc", fontSize: 20, fontWeight: "700" },
  subtitle: { color: "#94a3b8", fontSize: 13 },
  card: { backgroundColor: "#161822", padding: 14, borderRadius: 12, gap: 10 },
  input: {
    backgroundColor: "#0e0f14",
    color: "#f8fafc",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#272b3b",
  },
  primaryBtn: { backgroundColor: "#fe2c55", padding: 12, borderRadius: 10, alignItems: "center" },
  secondaryBtn: { backgroundColor: "#2563eb", padding: 12, borderRadius: 10, alignItems: "center" },
  btnText: { color: "#ffffff", fontWeight: "600" },
  previewBanner: {
    backgroundColor: "#1e293b",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  previewBannerText: { color: "#f8fafc", fontSize: 11, fontWeight: "600" },
});
