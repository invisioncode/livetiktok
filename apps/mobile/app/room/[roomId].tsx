import type { NormalizedMediaStats } from "@tiktok-live/media-protocol";
import type {
  ChatMessage,
  GuestInvitation,
  RoomRole,
  RoomStateSnapshot,
  WsServerEvent,
} from "@tiktok-live/shared-types";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  AppState,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ChatOverlay } from "../../src/components/ChatOverlay";
import { GuestManagerSheet } from "../../src/components/GuestManagerSheet";
import { StageGrid, type StageLayoutMode } from "../../src/components/StageGrid";
import { useAuth } from "../../src/context/AuthContext";
import {
  NativeWebRtcEngine,
  type NativeRemoteStreamEntry,
} from "../../src/media/native-webrtc-engine";
import { usePreview } from "../../src/preview/PreviewContext";
import { apiRequest, mobileApi } from "../../src/services/api";
import { COLORS, RADII, SPACING } from "../../src/theme/tokens";

export default function LiveRoomScreen() {
  const { apiBaseUrl, accessToken, user, preferredRid } = useAuth();
  const preview = usePreview();
  const isDemoMode = preview.demoMode;
  const params = useLocalSearchParams<{
    roomId: string;
    roomToken: string;
    role: RoomRole;
    autoPublish?: string;
    initialAudioMuted?: string;
    initialVideoMuted?: string;
  }>();

  const roomId = params.roomId || (isDemoMode ? "demo-room-1" : "");
  const roomToken = params.roomToken ?? "";
  const userId = user?.user_id ?? "";

  const [snapshot, setSnapshot] = useState<RoomStateSnapshot | null>(null);
  const [role, setRole] = useState<RoomRole>(params.role ?? "VIEWER");
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [layoutMode, setLayoutMode] = useState<StageLayoutMode>("spotlight");
  const [localStream, setLocalStream] = useState<{ url: string; webStream?: unknown } | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<NativeRemoteStreamEntry[]>([]);
  const [pubStats, setPubStats] = useState<NormalizedMediaStats | null>(null);
  const [subStats, setSubStats] = useState<NormalizedMediaStats | null>(null);
  const [audioMuted, setAudioMuted] = useState(params.initialAudioMuted === "1");
  const [videoMuted, setVideoMuted] = useState(params.initialVideoMuted === "1");
  const [isPublishing, setIsPublishing] = useState(false);
  const [pendingInvite, setPendingInvite] = useState<{
    invitation: GuestInvitation;
    nonce: string;
  } | null>(null);
  const [guestSheetOpen, setGuestSheetOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("Inappropriate behavior");
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  const engineRef = useRef<NativeWebRtcEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const disposedRef = useRef(false);

  const appendLog = (line: string) => {
    setLogs((prev) => [line, ...prev].slice(0, 20));
  };

  const demoRoomState = isDemoMode ? preview.getDemoRoomState(roomId, params.role) : null;
  const activeSnapshot = demoRoomState ? demoRoomState.snapshot : snapshot;
  const activeChat = demoRoomState ? demoRoomState.chat : chat;
  const effectiveRole = demoRoomState ? demoRoomState.role : role;
  const effectiveWsConnected = isDemoMode ? true : wsConnected;
  const effectivePubStats = isDemoMode
    ? { bytesSent: 428_510, bytesReceived: 0, roundTripTimeMs: 34, packetsLost: 0, framesPerSecond: 24 }
    : pubStats;
  const effectiveSubStats = isDemoMode
    ? { bytesSent: 0, bytesReceived: 1_240_900, roundTripTimeMs: 34, packetsLost: 1, framesPerSecond: 24 }
    : subStats;

  useEffect(() => {
    if (isDemoMode) {
      setIsPublishing(
        demoRoomState?.role === "HOST" ||
          demoRoomState?.role === "CO_HOST" ||
          demoRoomState?.role === "GUEST" ||
          params.autoPublish === "1",
      );
      setLogs(["[MOCK MODE] Demo UI preview active — Cloudflare Realtime SFU disabled"]);
      return;
    }
    if (!roomId || !roomToken || !userId) return;
    disposedRef.current = false;

    const engine = new NativeWebRtcEngine({
      apiBaseUrl,
      roomId,
      roomToken,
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

    if (params.autoPublish === "1") {
      void engine
        .startPublishing(userId, {
          initialAudioMuted: params.initialAudioMuted === "1",
          initialVideoMuted: params.initialVideoMuted === "1",
        })
        .then(() => setIsPublishing(true))
        .catch((err) => setStatusBanner(`Publish failed: ${err instanceof Error ? err.message : String(err)}`));
    }

    void engine.syncSubscriptions(preferredRid).catch((e) => appendLog(String(e)));

    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const connectWs = () => {
      if (disposedRef.current) return;
      const wsUrl = `${apiBaseUrl.replace(/^http/, "ws").replace(/\/+$/, "")}/api/v1/rooms/${roomId}/ws?token=${encodeURIComponent(roomToken)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setWsConnected(true);
        setReconnecting(false);
        setStatusBanner(null);
      };

      ws.onmessage = (ev) => {
        const msg = JSON.parse(String(ev.data)) as WsServerEvent;
        if (msg.type === "room.snapshot") {
          setSnapshot(msg.snapshot);
          setChat(msg.recentChat);
          const me = msg.snapshot.participants.find((p) => p.user_id === userId);
          if (me) setRole(me.role);
        } else if (msg.type === "room.state_updated") {
          setSnapshot(msg.snapshot);
          const me = msg.snapshot.participants.find((p) => p.user_id === userId);
          if (me) setRole(me.role);
          void engine.syncSubscriptions(preferredRid).catch((e) => appendLog(String(e)));
        } else if (msg.type === "chat.message") {
          setChat((prev) => [...prev, msg.message].slice(-100));
        } else if (msg.type === "chat.deleted") {
          setChat((prev) =>
            prev.map((m) => (m.id === msg.messageId ? { ...m, status: "DELETED", body: "" } : m)),
          );
        } else if (msg.type === "stage.invitation") {
          setPendingInvite({ invitation: msg.invitation, nonce: msg.nonce });
        } else if (msg.type === "stage.media_control" && msg.targetUserId === userId) {
          engine.enforceHostMute(msg.hostMutedAudio, msg.hostMutedVideo);
          setStatusBanner(
            msg.hostMutedAudio ? "Host muted your microphone" : "Host unmuted your microphone",
          );
        } else if (msg.type === "stage.removed" && msg.targetUserId === userId) {
          void engine.stopPublishing();
          setIsPublishing(false);
          setStatusBanner(`Removed from stage: ${msg.reason ?? "by host"}`);
        } else if (msg.type === "user.blocked" && msg.userId === userId) {
          setStatusBanner("You have been blocked from this room.");
          void engine.dispose();
          router.replace("/(tabs)");
        } else if (msg.type === "room.ended") {
          setStatusBanner(`Room ended: ${msg.reason}`);
          void engine.dispose();
        } else if (msg.type === "chat.error" || msg.type === "error") {
          setStatusBanner(`${msg.code}: ${msg.message}`);
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (disposedRef.current) return;
        setReconnecting(true);
        const delayMs = Math.min(15_000, 1000 * 2 ** attempt);
        attempt += 1;
        reconnectTimer = setTimeout(connectWs, delayMs);
      };
    };

    connectWs();
    pingTimer = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "ping" }));
      }
    }, 20_000);

    const appStateSub = AppState.addEventListener("change", (next) => {
      if (next === "active" || next === "background" || next === "inactive") {
        void engine.handleAppStateChange(next);
      }
    });

    return () => {
      disposedRef.current = true;
      appStateSub.remove();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      wsRef.current?.close();
      void engine.dispose();
    };
  }, [roomId, roomToken, apiBaseUrl, userId, preferredRid, isDemoMode]);

  const roomCall = <T,>(path: string, init?: RequestInit) =>
    apiRequest<T>(apiBaseUrl, `/api/v1/rooms/${roomId}${path}`, { ...init, token: roomToken });

  const canPublish = effectiveRole === "HOST" || effectiveRole === "CO_HOST" || effectiveRole === "GUEST";
  const canManageStage = effectiveRole === "HOST" || effectiveRole === "CO_HOST";
  const canModerate = effectiveRole === "HOST" || effectiveRole === "CO_HOST" || effectiveRole === "MODERATOR";
  const hasPendingReq = Boolean(
    activeSnapshot?.pending_guest_requests.some((r) => r.user_id === userId),
  );

  const handleTogglePublish = async () => {
    if (isDemoMode) {
      const nextPub = !isPublishing;
      setIsPublishing(nextPub);
      preview.toggleDemoPublishing(roomId, nextPub);
      return;
    }
    if (!engineRef.current || !userId) return;
    if (isPublishing) {
      await engineRef.current.stopPublishing();
      setIsPublishing(false);
    } else {
      try {
        await engineRef.current.startPublishing(userId, {
          initialAudioMuted: audioMuted,
          initialVideoMuted: videoMuted,
        });
        setIsPublishing(true);
      } catch (err) {
        setStatusBanner(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleToggleMic = () => {
    const next = !audioMuted;
    setAudioMuted(next);
    if (isDemoMode) {
      preview.setDemoSelfMuted(roomId, next, videoMuted);
      return;
    }
    engineRef.current?.setAudioMuted(next);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "media.self_mute", audioMuted: next }));
    }
  };

  const handleToggleCam = () => {
    const next = !videoMuted;
    setVideoMuted(next);
    if (isDemoMode) {
      preview.setDemoSelfMuted(roomId, audioMuted, next);
      return;
    }
    engineRef.current?.setVideoMuted(next);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "media.self_mute", videoMuted: next }));
    }
  };

  const handleLeaveRoom = async () => {
    if (isDemoMode) {
      if (effectiveRole !== "HOST" && isPublishing) {
        preview.setDemoRoomRole(roomId, "VIEWER");
      }
      router.back();
      return;
    }
    if (effectiveRole !== "HOST" && isPublishing) {
      await roomCall("/stage/leave", { method: "POST" }).catch(() => undefined);
    }
    await engineRef.current?.dispose();
    wsRef.current?.close();
    router.back();
  };

  const handleEndRoom = async () => {
    if (isDemoMode) {
      preview.endDemoRoom(roomId);
      router.replace("/(tabs)");
      return;
    }
    await roomCall("/end", { method: "POST" }).catch((e) => setStatusBanner(String(e)));
    await engineRef.current?.dispose();
    router.replace("/(tabs)");
  };

  return (
    <SafeAreaView style={styles.container}>
      <Stack.Screen options={{ title: activeSnapshot?.title ?? `Room ${roomId.slice(0, 8)}` }} />

      <ScrollView contentContainerStyle={styles.scroll}>
        {Platform.OS === "web" && (
          <View style={[styles.banner, isDemoMode ? { borderColor: "#f59e0b" } : { borderColor: "#10b981" }]}>
            <Text style={styles.bannerText}>
              {isDemoMode
                ? "MOCK MODE — Simulated stage video, chat & guest controls (no Cloudflare SFU)"
                : "REAL MODE — Web connected to live backend API & SFU signaling"}
            </Text>
            {isDemoMode && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {(["HOST", "GUEST", "VIEWER"] as RoomRole[]).map((r) => (
                  <Pressable
                    key={r}
                    style={[
                      styles.pillBtn,
                      effectiveRole === r && { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
                    ]}
                    onPress={() => {
                      preview.setDemoRoomRole(roomId, r);
                      setIsPublishing(r === "HOST" || r === "GUEST");
                    }}
                  >
                    <Text style={styles.pillText}>Preview as {r}</Text>
                  </Pressable>
                ))}
                <Pressable
                  style={styles.pillBtn}
                  onPress={() =>
                    setPendingInvite({
                      invitation: {
                        id: "demo-inv-1",
                        room_id: roomId,
                        inviter_user_id: activeSnapshot?.host_user_id ?? "host",
                        invitee_user_id: userId,
                        status: "PENDING",
                        expires_at: Date.now() + 60_000,
                        created_at: Date.now(),
                        responded_at: null,
                      },
                      nonce: "demo-nonce",
                    })
                  }
                >
                  <Text style={styles.pillText}>Simulate Invite</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}

        {(reconnecting || statusBanner) && (
          <View style={[styles.banner, reconnecting && styles.warnBanner]}>
            <Text style={styles.bannerText}>
              {reconnecting ? "Connection interrupted — reconnecting room signaling..." : statusBanner}
            </Text>
          </View>
        )}

        <View style={styles.topHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.roomTitle} numberOfLines={1}>
              {activeSnapshot?.title ?? "Loading Room..."}
            </Text>
            <Text style={styles.meta}>
              {activeSnapshot?.room_status ?? "CONNECTING"} · Role: {effectiveRole} · Stage{" "}
              {activeSnapshot?.stage_members.length ?? 0}/{activeSnapshot?.stage_capacity ?? 6} ·{" "}
              {activeSnapshot?.viewer_count ?? 0} viewers
            </Text>
          </View>
          <Pressable
            style={styles.pillBtn}
            onPress={() => setLayoutMode((m) => (m === "spotlight" ? "grid" : "spotlight"))}
          >
            <Text style={styles.pillText}>{layoutMode === "spotlight" ? "Grid" : "Spotlight"}</Text>
          </Pressable>
          <Pressable style={styles.pillBtn} onPress={() => setGuestSheetOpen(true)}>
            <Text style={styles.pillText}>
              Stage ({activeSnapshot?.pending_guest_requests.length ?? 0})
            </Text>
          </Pressable>
        </View>

        {pendingInvite && (
          <View style={styles.inviteBox}>
            <Text style={styles.inviteText}>Host invited you to join the live stage!</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable
                style={styles.acceptBtn}
                onPress={() => {
                  if (isDemoMode) {
                    setPendingInvite(null);
                    preview.setDemoRoomRole(roomId, "GUEST");
                    setIsPublishing(true);
                    return;
                  }
                  void roomCall(`/invitations/${pendingInvite.invitation.id}/respond`, {
                    method: "POST",
                    body: JSON.stringify({ nonce: pendingInvite.nonce, accept: true }),
                  })
                    .then(async () => {
                      setPendingInvite(null);
                      await engineRef.current?.startPublishing(userId);
                      setIsPublishing(true);
                    })
                    .catch((e) => setStatusBanner(String(e)));
                }}
              >
                <Text style={styles.btnText}>Accept & Publish</Text>
              </Pressable>
              <Pressable
                style={styles.declineBtn}
                onPress={() => {
                  if (isDemoMode) {
                    setPendingInvite(null);
                    return;
                  }
                  void roomCall(`/invitations/${pendingInvite.invitation.id}/respond`, {
                    method: "POST",
                    body: JSON.stringify({ nonce: pendingInvite.nonce, accept: false }),
                  }).then(() => setPendingInvite(null));
                }}
              >
                <Text style={styles.btnText}>Decline</Text>
              </Pressable>
            </View>
          </View>
        )}

        <StageGrid
          stageMembers={activeSnapshot?.stage_members ?? []}
          currentUserId={userId}
          activeSpeakerUserId={activeSnapshot?.active_speaker_user_id ?? null}
          layoutMode={layoutMode}
          localStream={localStream}
          remoteStreams={remoteStreams}
          canModerate={canManageStage}
          demoMode={isDemoMode}
          onSelectSpotlight={(targetUid) => {
            if (isDemoMode) {
              preview.setDemoActiveSpeaker(roomId, targetUid);
              return;
            }
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(
                JSON.stringify({ type: "media.active_speaker", activeSpeakerUserId: targetUid }),
              );
            }
          }}
        />

        <View style={styles.controlsBar}>
          {canPublish ? (
            <>
              <Pressable
                style={[styles.ctrlBtn, isPublishing ? styles.activeCtrl : styles.primaryCtrl]}
                onPress={() => void handleTogglePublish()}
              >
                <Text style={styles.btnText}>{isPublishing ? "Stop Stream" : "Go On Stage"}</Text>
              </Pressable>
              <Pressable style={styles.ctrlBtn} onPress={handleToggleMic}>
                <Text style={styles.btnText}>{audioMuted ? "Unmute Mic" : "Mute Mic"}</Text>
              </Pressable>
              <Pressable style={styles.ctrlBtn} onPress={handleToggleCam}>
                <Text style={styles.btnText}>{videoMuted ? "Cam On" : "Cam Off"}</Text>
              </Pressable>
              {Platform.OS !== "web" && (
                <Pressable
                  style={styles.ctrlBtn}
                  onPress={() => engineRef.current?.flipCamera()}
                >
                  <Text style={styles.btnText}>Flip</Text>
                </Pressable>
              )}
              {effectiveRole !== "HOST" && (
                <Pressable
                  style={styles.ctrlBtn}
                  onPress={() => {
                    if (isDemoMode) {
                      preview.setDemoRoomRole(roomId, "VIEWER");
                      setIsPublishing(false);
                      return;
                    }
                    void roomCall("/stage/leave", { method: "POST" })
                      .then(() => engineRef.current?.stopPublishing())
                      .then(() => setIsPublishing(false))
                      .catch((e) => setStatusBanner(String(e)));
                  }}
                >
                  <Text style={styles.btnText}>Step Down</Text>
                </Pressable>
              )}
            </>
          ) : (
            <Pressable
              style={[styles.primaryCtrl, hasPendingReq && styles.disabled]}
              disabled={hasPendingReq}
              onPress={() => {
                if (isDemoMode) {
                  preview.requestDemoStage(roomId);
                  setStatusBanner("Stage join request added (Demo Mode)");
                  return;
                }
                void roomCall("/requests", { method: "POST" }).catch((e) =>
                  setStatusBanner(String(e)),
                );
              }}
            >
              <Text style={styles.btnText}>
                {hasPendingReq ? "Stage Request Pending" : "Request Stage"}
              </Text>
            </Pressable>
          )}

          <Pressable style={styles.ctrlBtn} onPress={() => setReportOpen(true)}>
            <Text style={styles.btnText}>Report</Text>
          </Pressable>

          {effectiveRole === "HOST" ? (
            <Pressable style={styles.dangerBtn} onPress={() => void handleEndRoom()}>
              <Text style={styles.btnText}>End Live</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.dangerBtn} onPress={() => void handleLeaveRoom()}>
              <Text style={styles.btnText}>Leave</Text>
            </Pressable>
          )}
        </View>

        <ChatOverlay
          messages={activeChat}
          canModerate={canModerate}
          connected={effectiveWsConnected}
          onSend={(body) => {
            if (isDemoMode) {
              preview.addDemoChatMessage(roomId, body, effectiveRole);
              return;
            }
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({ type: "chat.send", body }));
            }
          }}
          onDeleteMessage={(messageId) => {
            if (isDemoMode) {
              preview.deleteDemoChatMessage(roomId, messageId);
              return;
            }
            void roomCall(`/chat/${messageId}`, { method: "DELETE" }).catch((e) =>
              setStatusBanner(String(e)),
            );
          }}
          onBlockUser={(targetUserId) => {
            if (isDemoMode) {
              preview.blockDemoUser(roomId, targetUserId);
              setStatusBanner(`Blocked ${targetUserId} (Demo Mode)`);
              return;
            }
            void roomCall("/blocks", {
              method: "POST",
              body: JSON.stringify({ targetUserId, reason: "Blocked by moderator" }),
            }).catch((e) => setStatusBanner(String(e)));
          }}
        />

        <View style={styles.statsBox}>
          <Text style={styles.statsText}>
            Pub: {effectivePubStats ? `${effectivePubStats.bytesSent}B · RTT ${effectivePubStats.roundTripTimeMs ?? "-"}ms` : "idle"} | Sub:{" "}
            {effectiveSubStats ? `${effectiveSubStats.bytesReceived}B · ${effectiveSubStats.framesPerSecond ?? "-"}fps · lost ${effectiveSubStats.packetsLost}` : "idle"}
          </Text>
          {logs.slice(0, 3).map((l, idx) => (
            <Text key={idx} style={styles.logText} numberOfLines={1}>
              {l}
            </Text>
          ))}
        </View>
      </ScrollView>

      <GuestManagerSheet
        visible={guestSheetOpen}
        snapshot={activeSnapshot}
        currentUserId={userId}
        role={effectiveRole}
        onClose={() => setGuestSheetOpen(false)}
        onInviteUser={(inviteeUserId) => {
          if (isDemoMode) {
            preview.inviteDemoUser(roomId, inviteeUserId);
            setStatusBanner(`Added ${inviteeUserId} to demo stage`);
            return;
          }
          void roomCall("/invitations", {
            method: "POST",
            body: JSON.stringify({ inviteeUserId }),
          })
            .then(() => setStatusBanner(`Invitation sent to ${inviteeUserId}`))
            .catch((e) => setStatusBanner(String(e)));
        }}
        onReviewRequest={(requestId, approve) => {
          if (isDemoMode) {
            preview.reviewDemoRequest(roomId, requestId, approve);
            return;
          }
          void roomCall(`/requests/${requestId}/review`, {
            method: "POST",
            body: JSON.stringify({ approve }),
          }).catch((e) => setStatusBanner(String(e)));
        }}
        onMuteGuest={(targetUserId, nextAudio, nextVideo) => {
          if (isDemoMode) {
            preview.muteDemoGuest(roomId, targetUserId, nextAudio, nextVideo);
            return;
          }
          void roomCall("/stage/mute", {
            method: "POST",
            body: JSON.stringify({
              targetUserId,
              audioMuted: nextAudio,
              videoMuted: nextVideo,
            }),
          }).catch((e) => setStatusBanner(String(e)));
        }}
        onRemoveGuest={(targetUserId) => {
          if (isDemoMode) {
            preview.removeDemoGuest(roomId, targetUserId);
            return;
          }
          void roomCall("/stage/remove", {
            method: "POST",
            body: JSON.stringify({ targetUserId, reason: "Removed by host" }),
          }).catch((e) => setStatusBanner(String(e)));
        }}
        onAssignRole={(targetUserId, nextRole) => {
          if (isDemoMode) {
            preview.assignDemoRole(roomId, targetUserId, nextRole);
            return;
          }
          void roomCall("/roles", {
            method: "POST",
            body: JSON.stringify({ targetUserId, role: nextRole }),
          }).catch((e) => setStatusBanner(String(e)));
        }}
      />

      <Modal visible={reportOpen} transparent animationType="fade" onRequestClose={() => setReportOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Report Livestream</Text>
            <TextInput
              style={styles.modalInput}
              value={reportReason}
              onChangeText={setReportReason}
              placeholder="Reason"
              placeholderTextColor={COLORS.textMuted}
            />
            <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
              <Pressable style={styles.ctrlBtn} onPress={() => setReportOpen(false)}>
                <Text style={styles.btnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.dangerBtn}
                onPress={() => {
                  if (isDemoMode) {
                    setReportOpen(false);
                    setStatusBanner("Report submitted (Demo Mode)");
                    return;
                  }
                  if (!accessToken) return;
                  void mobileApi
                    .submitReport(apiBaseUrl, accessToken, {
                      roomId,
                      targetUserId: activeSnapshot?.host_user_id,
                      reason: reportReason.trim() || "Policy violation",
                    })
                    .then(() => {
                      setReportOpen(false);
                      setStatusBanner("Report submitted to moderation team.");
                    })
                    .catch((e) => setStatusBanner(String(e)));
                }}
              >
                <Text style={styles.btnText}>Submit Report</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.md, gap: SPACING.sm },
  banner: { backgroundColor: COLORS.surfaceElevated, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.sm, padding: 8 },
  warnBanner: { borderColor: COLORS.warning },
  bannerText: { color: COLORS.textPrimary, fontSize: 11, fontWeight: "600" },
  topHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  roomTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: "700" },
  meta: { color: COLORS.textSecondary, fontSize: 11 },
  pillBtn: { backgroundColor: COLORS.surfaceElevated, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 10, paddingVertical: 6, borderRadius: RADII.full },
  pillText: { color: COLORS.textPrimary, fontSize: 11, fontWeight: "700" },
  inviteBox: { backgroundColor: "rgba(37, 244, 238, 0.12)", borderWidth: 1, borderColor: COLORS.accentCyan, borderRadius: RADII.md, padding: SPACING.md, gap: 8 },
  inviteText: { color: COLORS.textPrimary, fontSize: 13, fontWeight: "700" },
  acceptBtn: { backgroundColor: COLORS.success, paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADII.sm },
  declineBtn: { backgroundColor: COLORS.danger, paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADII.sm },
  controlsBar: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  ctrlBtn: { backgroundColor: COLORS.surfaceElevated, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 12, paddingVertical: 9, borderRadius: RADII.sm },
  activeCtrl: { backgroundColor: COLORS.accentBlue },
  primaryCtrl: { backgroundColor: COLORS.primary, paddingHorizontal: 14, paddingVertical: 9, borderRadius: RADII.sm },
  dangerBtn: { backgroundColor: COLORS.danger, paddingHorizontal: 12, paddingVertical: 9, borderRadius: RADII.sm },
  btnText: { color: "#ffffff", fontSize: 12, fontWeight: "700" },
  disabled: { opacity: 0.45 },
  statsBox: { backgroundColor: COLORS.surface, borderRadius: RADII.sm, padding: 8, borderWidth: 1, borderColor: COLORS.border },
  statsText: { color: COLORS.textSecondary, fontSize: 11 },
  logText: { color: COLORS.textMuted, fontSize: 10 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "center", padding: SPACING.lg },
  modalCard: { backgroundColor: COLORS.surface, borderRadius: RADII.md, padding: SPACING.lg, gap: SPACING.md, borderWidth: 1, borderColor: COLORS.border },
  modalTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: "700" },
  modalInput: { backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.sm, padding: 10 },
});
