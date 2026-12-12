import type { NormalizedMediaStats } from "@tiktok-live/media-protocol";
import type { RoomRole, RoomStateSnapshot, WsServerEvent } from "@tiktok-live/shared-types";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { VideoSurface } from "../../src/components/VideoSurface";
import {
  NativeWebRtcEngine,
  type NativeRemoteStreamEntry,
} from "../../src/media/native-webrtc-engine";

export default function FeasibilityRoomScreen() {
  const params = useLocalSearchParams<{
    roomId: string;
    apiBaseUrl: string;
    userId: string;
    roomToken: string;
    role: RoomRole;
  }>();

  const [snapshot, setSnapshot] = useState<RoomStateSnapshot | null>(null);
  const [localStream, setLocalStream] = useState<{ url: string; webStream?: unknown } | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<NativeRemoteStreamEntry[]>([]);
  const [pubStats, setPubStats] = useState<NormalizedMediaStats | null>(null);
  const [subStats, setSubStats] = useState<NormalizedMediaStats | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  const engineRef = useRef<NativeWebRtcEngine | null>(null);

  const appendLog = (line: string) => {
    setLogs((prev) => [line, ...prev].slice(0, 25));
  };

  useEffect(() => {
    if (!params.roomId || !params.apiBaseUrl || !params.roomToken) return;

    const engine = new NativeWebRtcEngine({
      apiBaseUrl: params.apiBaseUrl,
      roomId: params.roomId,
      roomToken: params.roomToken,
      callbacks: {
        onLocalStreamUrl: (url, webStream) =>
          setLocalStream(url ? { url, webStream } : null),
        onRemoteStreamsChanged: setRemoteStreams,
        onStats: (p, s) => {
          setPubStats(p);
          setSubStats(s);
        },
        onLog: appendLog,
      },
    });
    engineRef.current = engine;

    const wsUrl = `${params.apiBaseUrl.replace(/^http/, "ws").replace(/\/+$/, "")}/api/v1/rooms/${params.roomId}/ws?token=${encodeURIComponent(params.roomToken)}`;
    const ws = new WebSocket(wsUrl);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data)) as WsServerEvent;
      if (msg.type === "room.snapshot" || msg.type === "room.state_updated") {
        setSnapshot(msg.snapshot);
        void engine.syncSubscriptions().catch((e) => appendLog(String(e)));
      } else if (msg.type === "stage.removed" && msg.targetUserId === params.userId) {
        void engine.stopPublishing();
        appendLog("Removed from stage");
      } else if (msg.type === "room.ended") {
        void engine.dispose();
        appendLog(`Room ended: ${msg.reason}`);
      }
    };

    void engine.syncSubscriptions().catch((e) => appendLog(String(e)));

    return () => {
      ws.close();
      void engine.dispose();
    };
  }, [params.roomId, params.apiBaseUrl, params.roomToken, params.userId]);

  const canPublish = params.role === "HOST" || params.role === "CO_HOST" || params.role === "GUEST";

  return (
    <SafeAreaView style={styles.container}>
      <Stack.Screen options={{ title: `Room ${params.roomId?.slice(0, 8) ?? ""}` }} />

      {Platform.OS === "web" && (
        <View style={styles.previewBanner}>
          <Text style={styles.previewBannerText}>
            Web UI Preview — Native WebRTC requires Expo Development Build on iOS/Android
          </Text>
        </View>
      )}

      <Text style={styles.header}>
        Room {params.roomId?.slice(0, 8)} ({snapshot?.room_status ?? "CONNECTING"}) | Role: {params.role}
      </Text>
      <Text style={styles.meta}>
        Stage: {snapshot?.stage_members.length ?? 0}/{snapshot?.stage_capacity ?? 6} | Viewers:{" "}
        {snapshot?.viewer_count ?? 0}
      </Text>

      <View style={styles.actions}>
        {canPublish && (
          <Pressable
            style={styles.btn}
            onPress={() =>
              void engineRef.current?.startPublishing(params.userId).catch((e) => appendLog(String(e)))
            }
          >
            <Text style={styles.btnText}>Publish Stage A/V</Text>
          </Pressable>
        )}
        <Pressable
          style={styles.btnSecondary}
          onPress={() =>
            void fetch(`${params.apiBaseUrl.replace(/\/+$/, "")}/api/v1/rooms/${params.roomId}/requests`, {
              method: "POST",
              headers: { Authorization: `Bearer ${params.roomToken}` },
            }).catch((e) => appendLog(String(e)))
          }
        >
          <Text style={styles.btnText}>Request Stage</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.grid}>
        {localStream && (
          <VideoSurface
            streamUrl={localStream.url}
            webStream={localStream.webStream}
            style={styles.videoTile}
            mirror
          />
        )}
        {remoteStreams
          .filter((s) => s.kind === "video")
          .map((s) => (
            <VideoSurface
              key={s.trackId}
              streamUrl={s.streamUrl}
              webStream={s.webStream}
              style={styles.videoTile}
            />
          ))}
        {!localStream && remoteStreams.length === 0 && (
          <View style={styles.emptyStage}>
            <Text style={styles.emptyStageText}>
              Stage ready ({snapshot?.stage_members.length ?? 0}/{snapshot?.stage_capacity ?? 6} slots occupied)
            </Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.statsBox}>
        <Text style={styles.statsText}>
          Pub: {pubStats ? `${pubStats.bytesSent}B | RTT ${pubStats.roundTripTimeMs ?? "-"}ms` : "idle"} | Sub:{" "}
          {subStats ? `${subStats.bytesReceived}B | ${subStats.framesPerSecond ?? "-"}fps` : "idle"}
        </Text>
        {logs.slice(0, 4).map((l, idx) => (
          <Text key={idx} style={styles.logText} numberOfLines={1}>
            {l}
          </Text>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12, backgroundColor: "#0e0f14", gap: 8 },
  previewBanner: {
    backgroundColor: "#1e293b",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  previewBannerText: { color: "#f8fafc", fontSize: 11, fontWeight: "600" },
  header: { color: "#f8fafc", fontSize: 16, fontWeight: "700" },
  meta: { color: "#94a3b8", fontSize: 12 },
  actions: { flexDirection: "row", gap: 8 },
  btn: { backgroundColor: "#fe2c55", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  btnSecondary: { backgroundColor: "#2563eb", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  btnText: { color: "#ffffff", fontWeight: "600", fontSize: 13 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  videoTile: { width: "48%", height: 220, backgroundColor: "#161822", borderRadius: 10 },
  emptyStage: {
    width: "100%",
    height: 180,
    backgroundColor: "#161822",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#272b3b",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyStageText: { color: "#94a3b8", fontSize: 13 },
  statsBox: { backgroundColor: "#161822", padding: 8, borderRadius: 8 },
  statsText: { color: "#cbd5e1", fontSize: 11 },
  logText: { color: "#64748b", fontSize: 11 },
});
