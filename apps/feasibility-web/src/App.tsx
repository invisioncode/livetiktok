import type { NormalizedMediaStats } from "@tiktok-live/media-protocol";
import {
  validatePublicApiBaseUrl,
  type AppDeploymentEnvironment,
  type AudienceSubscriptionPolicy,
  type ChatMessage,
  type RoomRole,
  type RoomStateSnapshot,
  type WsServerEvent,
} from "@tiktok-live/shared-types";
import { useEffect, useRef, useState } from "react";
import { BrowserWebRtcClient, type RemoteMediaStreamEntry } from "./media/browser-webrtc-client.js";

function getFeasibilityEnv(): AppDeploymentEnvironment {
  const raw = String(import.meta.env.VITE_APP_ENV ?? "").trim().toLowerCase();
  if (raw === "development" || raw === "staging" || raw === "production") {
    return raw;
  }
  return import.meta.env.PROD ? "staging" : "development";
}

function StreamTile(props: { stream: MediaStream; label: string; muted?: boolean }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = props.stream;
    }
  }, [props.stream]);

  return (
    <div style={{ background: "#1b1d26", borderRadius: 10, padding: 8, border: "1px solid #2e3242" }}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={props.muted}
        style={{ width: "100%", height: 180, objectFit: "cover", borderRadius: 8, background: "#090a0f" }}
      />
      <div style={{ fontSize: 12, marginTop: 4, color: "#cbd5e1" }}>{props.label}</div>
    </div>
  );
}

export function App() {
  const appEnv = getFeasibilityEnv();
  const initialValidation = validatePublicApiBaseUrl(import.meta.env.VITE_API_BASE_URL, appEnv);
  const allowDevToken = import.meta.env.DEV && appEnv === "development";

  const [apiBaseUrl, setApiBaseUrl] = useState(initialValidation.normalizedUrl);
  const [configError, setConfigError] = useState<string | null>(initialValidation.error);
  const [userId, setUserId] = useState(() => `user-${Math.floor(Math.random() * 9000 + 1000)}`);
  const [displayName, setDisplayName] = useState("Feasibility User");
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [roomTitle, setRoomTitle] = useState("Phase 1 Multi-Guest Proof");
  const [stageCapacity, setStageCapacity] = useState(6);
  const [policy, setPolicy] = useState<AudienceSubscriptionPolicy>(
    "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO",
  );
  const [roomIdInput, setRoomIdInput] = useState("");
  const [roomToken, setRoomToken] = useState("");
  const [role, setRole] = useState<RoomRole | null>(null);
  const [snapshot, setSnapshot] = useState<RoomStateSnapshot | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [inviteUserId, setInviteUserId] = useState("");
  const [pendingInvite, setPendingInvite] = useState<{ id: string; nonce: string } | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteEntries, setRemoteEntries] = useState<RemoteMediaStreamEntry[]>([]);
  const [pubStats, setPubStats] = useState<NormalizedMediaStats | null>(null);
  const [subStats, setSubStats] = useState<NormalizedMediaStats | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  const webrtcRef = useRef<BrowserWebRtcClient | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const appendLog = (line: string) => {
    setLogs((prev) => [`${new Date().toLocaleTimeString()} ${line}`, ...prev].slice(0, 40));
  };

  async function apiCall<T>(path: string, token: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}${path}`, {
      ...init,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
      },
    });
    const data = (await res.json()) as T & { error?: { code: string; message: string } };
    if (!res.ok) {
      throw new Error(`${data.error?.code ?? res.status}: ${data.error?.message ?? "Error"}`);
    }
    return data;
  }

  function connectRoomSocket(targetRoomId: string, token: string) {
    wsRef.current?.close();
    const wsUrl = `${apiBaseUrl.replace(/^http/, "ws").replace(/\/+$/, "")}/api/v1/rooms/${targetRoomId}/ws?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data)) as WsServerEvent;
      if (msg.type === "room.snapshot") {
        setSnapshot(msg.snapshot);
        setChat(msg.recentChat);
      } else if (msg.type === "room.state_updated") {
        setSnapshot(msg.snapshot);
        void webrtcRef.current?.syncSubscriptions().catch((e) => appendLog(String(e)));
      } else if (msg.type === "chat.message") {
        setChat((prev) => [...prev, msg.message].slice(-100));
      } else if (msg.type === "chat.deleted") {
        setChat((prev) =>
          prev.map((m) => (m.id === msg.messageId ? { ...m, status: "DELETED", body: "" } : m)),
        );
      } else if (msg.type === "stage.invitation") {
        setPendingInvite({ id: msg.invitation.id, nonce: msg.nonce });
        appendLog(`Received stage invitation ${msg.invitation.id}`);
      } else if (msg.type === "stage.removed" && msg.targetUserId === userId) {
        void webrtcRef.current?.stopPublishing();
        appendLog(`Removed from stage: ${msg.reason ?? "by host"}`);
      } else if (msg.type === "room.ended") {
        void webrtcRef.current?.dispose();
        appendLog(`Room ended: ${msg.reason}`);
      } else if (msg.type === "chat.error" || msg.type === "error") {
        appendLog(`[${msg.type}] ${msg.code}: ${msg.message}`);
      }
    };
  }

  function initWebRtc(targetRoomId: string, token: string) {
    void webrtcRef.current?.dispose();
    webrtcRef.current = new BrowserWebRtcClient({
      apiBaseUrl,
      roomId: targetRoomId,
      roomToken: token,
      callbacks: {
        onLocalStream: setLocalStream,
        onRemoteStreamsChanged: setRemoteEntries,
        onStats: (p, s) => {
          setPubStats(p);
          setSubStats(s);
        },
        onLog: appendLog,
      },
    });
  }

  async function handleDevLogin() {
    if (!allowDevToken) return;
    const res = await apiCall<{ accessToken: string }>("/api/v1/dev/token", "", {
      method: "POST",
      body: JSON.stringify({ userId, displayName }),
    });
    setAccessToken(res.accessToken);
    appendLog(`Authenticated dev user ${userId}`);
  }

  async function handlePasswordLogin() {
    const res = await apiCall<{
      accessToken: string;
      user: { user_id: string; display_name: string };
    }>("/api/v1/auth/login", "", {
      method: "POST",
      body: JSON.stringify({ identifier: loginIdentifier, password: loginPassword }),
    });
    setUserId(res.user.user_id);
    setDisplayName(res.user.display_name);
    setAccessToken(res.accessToken);
    appendLog(`Authenticated staging/prod user ${res.user.user_id}`);
  }

  async function handleCreateRoom() {
    const res = await apiCall<{ room: RoomStateSnapshot; roomToken: string }>(
      "/api/v1/rooms",
      accessToken,
      {
        method: "POST",
        body: JSON.stringify({ title: roomTitle, stageCapacity, audienceSubscriptionPolicy: policy }),
      },
    );
    setSnapshot(res.room);
    setRoomIdInput(res.room.room_id);
    setRoomToken(res.roomToken);
    setRole("HOST");
    initWebRtc(res.room.room_id, res.roomToken);
    connectRoomSocket(res.room.room_id, res.roomToken);
    appendLog(`Created room ${res.room.room_id} (status=${res.room.room_status})`);
  }

  async function handleJoinRoom() {
    const res = await apiCall<{ room: RoomStateSnapshot; role: RoomRole; roomToken: string }>(
      `/api/v1/rooms/${roomIdInput}/join`,
      accessToken,
      { method: "POST" },
    );
    setSnapshot(res.room);
    setRoomToken(res.roomToken);
    setRole(res.role);
    initWebRtc(res.room.room_id, res.roomToken);
    connectRoomSocket(res.room.room_id, res.roomToken);
    await webrtcRef.current?.syncSubscriptions();
    appendLog(`Joined room ${res.room.room_id} as ${res.role}`);
  }

  return (
    <div style={{ maxWidth: 1200, margin: "0 auto", padding: 16 }}>
      <h1 style={{ marginTop: 0 }}>Multi-Guest SFU Feasibility Harness ({appEnv})</h1>
      {configError && (
        <div style={{ background: "#451a1a", color: "#fca5a5", padding: 10, borderRadius: 8, marginBottom: 12 }}>
          {configError}
        </div>
      )}

      <section style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
        <div style={{ background: "#161822", padding: 12, borderRadius: 10 }}>
          <h3>1. Identity & Room Setup</h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <input
              value={apiBaseUrl}
              disabled={appEnv !== "development"}
              onChange={(e) => {
                setApiBaseUrl(e.target.value);
                const check = validatePublicApiBaseUrl(e.target.value, appEnv);
                setConfigError(check.valid ? null : check.error);
              }}
              placeholder="API URL (HTTPS)"
            />
            <input value={loginIdentifier} onChange={(e) => setLoginIdentifier(e.target.value)} placeholder="Username / Email" />
            <input type="password" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} placeholder="Password" />
            <button disabled={Boolean(configError) || !loginIdentifier || !loginPassword} onClick={() => void handlePasswordLogin().catch((e) => appendLog(String(e)))}>
              Sign In
            </button>
          </div>
          {allowDevToken && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <input value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="userId" />
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Display Name" />
              <button onClick={() => void handleDevLogin().catch((e) => appendLog(String(e)))}>Get Dev Token</button>
            </div>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <input value={roomTitle} onChange={(e) => setRoomTitle(e.target.value)} placeholder="Room Title" />
            <input
              type="number"
              min={1}
              max={12}
              value={stageCapacity}
              onChange={(e) => setStageCapacity(Number(e.target.value))}
              style={{ width: 60 }}
            />
            <select value={policy} onChange={(e) => setPolicy(e.target.value as AudienceSubscriptionPolicy)}>
              <option value="HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO">Host+Active Video + All Audio</option>
              <option value="ALL_STAGE_VIDEO">All Stage Video</option>
              <option value="AUDIO_ONLY">Audio Only</option>
            </select>
            <button disabled={!accessToken} onClick={() => void handleCreateRoom().catch((e) => appendLog(String(e)))}>
              Create Room (Host)
            </button>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input value={roomIdInput} onChange={(e) => setRoomIdInput(e.target.value)} placeholder="Room ID" style={{ width: 280 }} />
            <button disabled={!accessToken || !roomIdInput} onClick={() => void handleJoinRoom().catch((e) => appendLog(String(e)))}>
              Join Room
            </button>
          </div>
        </div>

        <div style={{ background: "#161822", padding: 12, borderRadius: 10 }}>
          <h3>2. Media & Stage Controls ({role ?? "Disconnected"})</h3>
          {snapshot && (
            <p style={{ margin: "4px 0", fontSize: 13 }}>
              Room: <code>{snapshot.room_id}</code> | Status: <strong>{snapshot.room_status}</strong> | Stage:{" "}
              {snapshot.stage_members.length}/{snapshot.stage_capacity} | Viewers: {snapshot.viewer_count}
            </p>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            <button
              disabled={!roomToken}
              onClick={() =>
                void webrtcRef.current?.startPublishing(userId).catch((e) => appendLog(String(e)))
              }
            >
              Publish Camera + Mic
            </button>
            <button
              disabled={!roomToken}
              onClick={() => void webrtcRef.current?.syncSubscriptions().catch((e) => appendLog(String(e)))}
            >
              Sync Subscriptions
            </button>
            <button
              disabled={!roomToken || !snapshot}
              onClick={() =>
                void apiCall(`/api/v1/rooms/${snapshot!.room_id}/requests`, roomToken, { method: "POST" }).catch((e) =>
                  appendLog(String(e)),
                )
              }
            >
              Request Stage
            </button>
            <button
              disabled={!roomToken || !snapshot}
              onClick={() =>
                void apiCall(`/api/v1/rooms/${snapshot!.room_id}/stage/leave`, roomToken, { method: "POST" })
                  .then(() => webrtcRef.current?.stopPublishing())
                  .catch((e) => appendLog(String(e)))
              }
            >
              Leave Stage
            </button>
            <button
              disabled={!roomToken || !snapshot || role !== "HOST"}
              onClick={() =>
                void apiCall(`/api/v1/rooms/${snapshot!.room_id}/end`, roomToken, { method: "POST" }).catch((e) =>
                  appendLog(String(e)),
                )
              }
            >
              End Room
            </button>
          </div>
          {pendingInvite && snapshot && (
            <div style={{ marginTop: 8, padding: 8, background: "#24283b", borderRadius: 6 }}>
              <span>Stage Invitation Pending: </span>
              <button
                onClick={() =>
                  void apiCall(
                    `/api/v1/rooms/${snapshot.room_id}/invitations/${pendingInvite.id}/respond`,
                    roomToken,
                    { method: "POST", body: JSON.stringify({ nonce: pendingInvite.nonce, accept: true }) },
                  ).then(() => setPendingInvite(null))
                }
              >
                Accept
              </button>
              <button
                onClick={() =>
                  void apiCall(
                    `/api/v1/rooms/${snapshot.room_id}/invitations/${pendingInvite.id}/respond`,
                    roomToken,
                    { method: "POST", body: JSON.stringify({ nonce: pendingInvite.nonce, accept: false }) },
                  ).then(() => setPendingInvite(null))
                }
              >
                Reject
              </button>
            </div>
          )}
        </div>
      </section>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10, marginBottom: 16 }}>
        {localStream && <StreamTile stream={localStream} label={`Local (${userId})`} muted />}
        {remoteEntries
          .filter((e) => e.kind === "video")
          .map((e) => (
            <StreamTile key={e.trackId} stream={e.stream} label={`Remote Video (${e.trackId.slice(0, 8)})`} />
          ))}
      </section>

      <section style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
        <div style={{ background: "#161822", padding: 12, borderRadius: 10 }}>
          <h3>Stage & Pending Requests</h3>
          <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
            <input value={inviteUserId} onChange={(e) => setInviteUserId(e.target.value)} placeholder="Invite userId" />
            <button
              disabled={!snapshot || !roomToken}
              onClick={() =>
                void apiCall(`/api/v1/rooms/${snapshot!.room_id}/invitations`, roomToken, {
                  method: "POST",
                  body: JSON.stringify({ inviteeUserId: inviteUserId }),
                }).catch((e) => appendLog(String(e)))
              }
            >
              Invite
            </button>
          </div>
          {snapshot?.stage_members.map((m) => (
            <div key={m.user_id} style={{ fontSize: 13, marginBottom: 4 }}>
              #{m.slot_index} {m.display_name} ({m.role}, {m.state}){" "}
              {role === "HOST" && m.user_id !== userId && (
                <button
                  onClick={() =>
                    void apiCall(`/api/v1/rooms/${snapshot.room_id}/stage/remove`, roomToken, {
                      method: "POST",
                      body: JSON.stringify({ targetUserId: m.user_id }),
                    }).catch((e) => appendLog(String(e)))
                  }
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          {snapshot?.pending_guest_requests.map((r) => (
            <div key={r.id} style={{ fontSize: 13, marginTop: 6 }}>
              Request: {r.display_name} ({r.user_id}){" "}
              <button
                onClick={() =>
                  void apiCall(`/api/v1/rooms/${snapshot.room_id}/requests/${r.id}/review`, roomToken, {
                    method: "POST",
                    body: JSON.stringify({ approve: true }),
                  })
                }
              >
                Approve
              </button>
              <button
                onClick={() =>
                  void apiCall(`/api/v1/rooms/${snapshot.room_id}/requests/${r.id}/review`, roomToken, {
                    method: "POST",
                    body: JSON.stringify({ approve: false }),
                  })
                }
              >
                Reject
              </button>
            </div>
          ))}
        </div>

        <div style={{ background: "#161822", padding: 12, borderRadius: 10 }}>
          <h3>Live Chat</h3>
          <div style={{ height: 150, overflowY: "auto", fontSize: 13, marginBottom: 8 }}>
            {chat.map((m) => (
              <div key={m.id}>
                <strong>{m.display_name}:</strong> {m.status === "DELETED" ? "[deleted]" : m.body}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Message..." />
            <button
              disabled={!wsRef.current || !chatInput}
              onClick={() => {
                wsRef.current?.send(JSON.stringify({ type: "chat.send", body: chatInput }));
                setChatInput("");
              }}
            >
              Send
            </button>
          </div>
        </div>

        <div style={{ background: "#161822", padding: 12, borderRadius: 10 }}>
          <h3>RTCStatsReport & Event Log</h3>
          <div style={{ fontSize: 12, marginBottom: 8 }}>
            <div>Pub: {pubStats ? `${pubStats.bytesSent}B sent | RTT ${pubStats.roundTripTimeMs ?? "-"}ms` : "idle"}</div>
            <div>
              Sub:{" "}
              {subStats
                ? `${subStats.bytesReceived}B recv | fps ${subStats.framesPerSecond ?? "-"} | lost ${subStats.packetsLost}`
                : "idle"}
            </div>
          </div>
          <div style={{ height: 130, overflowY: "auto", fontSize: 11, fontFamily: "monospace", color: "#94a3b8" }}>
            {logs.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
