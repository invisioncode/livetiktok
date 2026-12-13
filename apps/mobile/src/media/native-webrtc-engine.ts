import {
  SerializedSessionQueue,
  normalizeRtcStats,
  type NormalizedMediaStats,
} from "@tiktok-live/media-protocol";
import type {
  IceServerConfig,
  SfuNegotiationResponse,
  SubscribeSyncResponse,
  SubscribedTrackMapping,
} from "@tiktok-live/shared-types";
import { PermissionsAndroid, Platform, type Permission } from "react-native";
import {
  MediaStream,
  RTCPeerConnection,
  RTCSessionDescription,
  mediaDevices,
  permissions,
} from "react-native-webrtc";

export interface NativeRemoteStreamEntry {
  trackId: string;
  mid: string | null;
  publisherUserId: string | null;
  trackName: string | null;
  kind: "audio" | "video";
  streamUrl: string;
  webStream?: unknown;
}

export interface NativeEngineCallbacks {
  onLocalStreamUrl: (url: string | null, webStream?: unknown) => void;
  onRemoteStreamsChanged: (entries: NativeRemoteStreamEntry[]) => void;
  onStats: (pubStats: NormalizedMediaStats | null, subStats: NormalizedMediaStats | null) => void;
  onConnectionState?: (role: "pub" | "sub", state: string) => void;
  onLog: (line: string) => void;
}

export async function ensureStageMediaPermissions(): Promise<{
  cameraGranted: boolean;
  micGranted: boolean;
}> {
  if (Platform.OS === "android") {
    const perms: Permission[] = [
      PermissionsAndroid.PERMISSIONS.CAMERA,
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    ];
    if (Number(Platform.Version) >= 31 && PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT) {
      perms.push(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
    }
    const result = await PermissionsAndroid.requestMultiple(perms);
    return {
      cameraGranted: result[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED,
      micGranted:
        result[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED,
    };
  }

  const cam = await permissions.request({ name: "camera" });
  const mic = await permissions.request({ name: "microphone" });
  return {
    cameraGranted: cam === permissions.RESULT.GRANTED || cam === true,
    micGranted: mic === permissions.RESULT.GRANTED || mic === true,
  };
}

export class NativeWebRtcEngine {
  private readonly queue = new SerializedSessionQueue();
  private readonly apiBaseUrl: string;
  private readonly roomId: string;
  private readonly roomToken: string;
  private readonly callbacks: NativeEngineCallbacks;

  private pubPc: RTCPeerConnection | null = null;
  private subPc: RTCPeerConnection | null = null;
  private pubSessionId: string | null = null;
  private subSessionId: string | null = null;
  private pubAttemptId = 0;
  private subAttemptId = 0;
  private publishingUserId: string | null = null;
  private localStream: MediaStream | null = null;
  private remoteEntries = new Map<string, NativeRemoteStreamEntry>();
  private midMapping = new Map<string, SubscribedTrackMapping>();
  private statsTimer: ReturnType<typeof setInterval> | null = null;

  private selfAudioMuted = false;
  private selfVideoMuted = false;
  private hostAudioMuted = false;
  private hostVideoMuted = false;
  private disposed = false;

  constructor(input: {
    apiBaseUrl: string;
    roomId: string;
    roomToken: string;
    callbacks: NativeEngineCallbacks;
  }) {
    this.apiBaseUrl = input.apiBaseUrl.replace(/\/+$/, "");
    this.roomId = input.roomId;
    this.roomToken = input.roomToken;
    this.callbacks = input.callbacks;
  }

  private async apiJson<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.apiBaseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.roomToken}`,
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
      },
    });
    const text = await res.text();
    const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    if (!res.ok) {
      const errObj = data.error as { code?: string; message?: string } | undefined;
      const err = new Error(`${errObj?.code ?? res.status}: ${errObj?.message ?? "Request failed"}`) as Error & {
        status?: number;
        code?: string;
      };
      err.status = res.status;
      if (errObj?.code) err.code = errObj.code;
      throw err;
    }
    return data as T;
  }

  private async fetchIceServers(): Promise<IceServerConfig[]> {
    const res = await this.apiJson<{ iceServers: IceServerConfig[] }>(
      `/api/v1/rooms/${this.roomId}/media/ice-servers`,
      { method: "POST" },
    );
    return res.iceServers;
  }

  private applyEffectiveLocalTrackState(): void {
    if (!this.localStream) return;
    const allowAudio = !this.selfAudioMuted && !this.hostAudioMuted;
    const allowVideo = !this.selfVideoMuted && !this.hostVideoMuted;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = allowAudio;
    }
    for (const track of this.localStream.getVideoTracks()) {
      track.enabled = allowVideo;
    }
  }

  setAudioMuted(muted: boolean): void {
    this.selfAudioMuted = muted;
    this.applyEffectiveLocalTrackState();
  }

  setVideoMuted(muted: boolean): void {
    this.selfVideoMuted = muted;
    this.applyEffectiveLocalTrackState();
  }

  enforceHostMute(hostAudioMuted: boolean, hostVideoMuted: boolean): void {
    this.hostAudioMuted = hostAudioMuted;
    this.hostVideoMuted = hostVideoMuted;
    this.applyEffectiveLocalTrackState();
  }

  flipCamera(): boolean {
    const videoTrack = this.localStream?.getVideoTracks()[0];
    if (!videoTrack) return false;
    videoTrack._switchCamera();
    return true;
  }

  async handleAppStateChange(nextState: "active" | "background" | "inactive"): Promise<void> {
    if (this.disposed) return;
    if (nextState === "background" || nextState === "inactive") {
      if (this.localStream) {
        for (const track of this.localStream.getVideoTracks()) {
          track.enabled = false;
        }
      }
      this.callbacks.onLog(`[appState] Paused local camera in ${nextState}`);
    } else if (nextState === "active") {
      this.applyEffectiveLocalTrackState();
      await this.syncSubscriptions().catch((err) => this.callbacks.onLog(`[appState] Sync err: ${String(err)}`));
    }
  }

  private emitRemoteEntries(): void {
    const hydrated: NativeRemoteStreamEntry[] = [];
    for (const entry of this.remoteEntries.values()) {
      const mapping = entry.mid ? this.midMapping.get(entry.mid) : undefined;
      hydrated.push({
        ...entry,
        publisherUserId: mapping?.publisherUserId ?? entry.publisherUserId,
        trackName: mapping?.trackName ?? entry.trackName,
      });
    }
    this.callbacks.onRemoteStreamsChanged(hydrated);
  }

  private startStatsPolling(): void {
    if (this.statsTimer) return;
    this.statsTimer = setInterval(async () => {
      if (this.disposed) return;
      try {
        const pubStats = this.pubPc
          ? normalizeRtcStats((await this.pubPc.getStats()) as unknown as Iterable<[string, Record<string, unknown>]>)
          : null;
        const subStats = this.subPc
          ? normalizeRtcStats((await this.subPc.getStats()) as unknown as Iterable<[string, Record<string, unknown>]>)
          : null;
        this.callbacks.onStats(pubStats, subStats);
      } catch {
        // Ignore transient stats errors while closing PeerConnections
      }
    }, 2500);
  }

  async startPublishing(
    userId: string,
    options?: { initialAudioMuted?: boolean; initialVideoMuted?: boolean },
  ): Promise<void> {
    if (this.disposed) return;
    this.publishingUserId = userId;
    if (options?.initialAudioMuted !== undefined) this.selfAudioMuted = options.initialAudioMuted;
    if (options?.initialVideoMuted !== undefined) this.selfVideoMuted = options.initialVideoMuted;

    const granted = await ensureStageMediaPermissions();
    if (!granted.micGranted || !granted.cameraGranted) {
      throw new Error("Camera and microphone permissions are required to broadcast on stage");
    }

    await this.stopPublishing({ releaseLocalStream: false });

    if (!this.localStream) {
      const iceStream = (await mediaDevices.getUserMedia({
        audio: true,
        video: {
          width: 540,
          height: 960,
          frameRate: 24,
          facingMode: "user",
        },
      })) as MediaStream;
      this.localStream = iceStream;
      this.applyEffectiveLocalTrackState();
      this.callbacks.onLocalStreamUrl(iceStream.toURL());
    }

    const iceServers = await this.fetchIceServers();
    const { sessionId } = await this.apiJson<{ sessionId: string }>(
      `/api/v1/rooms/${this.roomId}/media/publish/session`,
      { method: "POST" },
    );

    const attemptId = this.queue.beginAttempt(sessionId);
    this.pubSessionId = sessionId;
    this.pubAttemptId = attemptId;

    await this.queue.enqueue(sessionId, attemptId, async () => {
      const pc = new RTCPeerConnection({ iceServers });
      this.pubPc = pc;

      pc.addEventListener("iceconnectionstatechange", () => {
        this.callbacks.onConnectionState?.("pub", pc.iceConnectionState);
        this.callbacks.onLog(`[pubPC] ice=${pc.iceConnectionState}`);
        if (pc.iceConnectionState === "failed" && !this.disposed && this.publishingUserId) {
          this.callbacks.onLog("[pubPC] ICE failed — recreating publish session");
          void this.startPublishing(this.publishingUserId).catch((e) =>
            this.callbacks.onLog(`[pubPC] Recovery error: ${String(e)}`),
          );
        }
      });

      const stream = this.localStream!;
      const transceivers: Array<{ kind: "audio" | "video"; transceiver: ReturnType<RTCPeerConnection["addTransceiver"]> }> = [];
      for (const track of stream.getTracks()) {
        const kind = track.kind === "audio" ? "audio" : "video";
        const transceiver = pc.addTransceiver(track, { direction: "sendonly" });
        transceivers.push({ kind, transceiver });
      }

      const offer = await pc.createOffer({});
      await pc.setLocalDescription(offer);

      const tracksMeta = transceivers.map((item, idx) => ({
        trackName: `${userId}-${item.kind}`,
        mid: item.transceiver.mid ?? String(idx),
        kind: item.kind,
        rids: [] as string[],
      }));

      const res = await this.apiJson<{ sfu: SfuNegotiationResponse; committedCount: number }>(
        `/api/v1/rooms/${this.roomId}/media/publish/tracks`,
        {
          method: "POST",
          body: JSON.stringify({
            sessionId,
            offerSdp: offer.sdp ?? "",
            tracks: tracksMeta,
          }),
        },
      );

      if (res.sfu.sessionDescription) {
        await pc.setRemoteDescription(new RTCSessionDescription(res.sfu.sessionDescription));
      }
      this.callbacks.onLog(`[pubPC] Published ${res.committedCount} tracks on ${sessionId}`);
    });

    this.startStatsPolling();
  }

  private resetSubSession(): void {
    if (this.subSessionId) {
      const deadId = this.subSessionId;
      this.queue.invalidate(deadId);
      void this.apiJson(`/api/v1/rooms/${this.roomId}/media/sessions/${deadId}`, {
        method: "DELETE",
      }).catch(() => undefined);
    }
    this.subSessionId = null;
    this.subAttemptId += 1;
    if (this.subPc) {
      this.subPc.close();
      this.subPc = null;
    }
    this.midMapping.clear();
    this.remoteEntries.clear();
    this.callbacks.onRemoteStreamsChanged([]);
  }

  async syncSubscriptions(preferredRid?: string, recoveryAttempt = 0): Promise<void> {
    if (this.disposed) return;

    if (!this.subSessionId || !this.subPc) {
      const iceServers = await this.fetchIceServers();
      const { sessionId } = await this.apiJson<{ sessionId: string }>(
        `/api/v1/rooms/${this.roomId}/media/subscribe/session`,
        { method: "POST" },
      );
      this.subSessionId = sessionId;
      this.subAttemptId = this.queue.beginAttempt(sessionId);

      const pc = new RTCPeerConnection({ iceServers });
      this.subPc = pc;
      pc.addEventListener("track", (ev) => {
        if (!ev.track) return;
        const stream = ev.streams[0] ?? new MediaStream([ev.track]);
        const kind = ev.track.kind === "audio" ? "audio" : "video";
        const mid = ev.transceiver?.mid ?? null;
        const mapping = mid ? this.midMapping.get(mid) : undefined;
        this.remoteEntries.set(ev.track.id, {
          trackId: ev.track.id,
          mid,
          publisherUserId: mapping?.publisherUserId ?? null,
          trackName: mapping?.trackName ?? null,
          kind,
          streamUrl: stream.toURL(),
        });
        this.emitRemoteEntries();
      });
      pc.addEventListener("iceconnectionstatechange", () => {
        this.callbacks.onConnectionState?.("sub", pc.iceConnectionState);
        this.callbacks.onLog(`[subPC] ice=${pc.iceConnectionState}`);
        if (pc.iceConnectionState === "failed" && !this.disposed && recoveryAttempt < 2) {
          this.callbacks.onLog("[subPC] ICE failed — recreating subscribe session");
          this.resetSubSession();
          void this.syncSubscriptions(preferredRid, recoveryAttempt + 1).catch((e) =>
            this.callbacks.onLog(`[subPC] Recovery error: ${String(e)}`),
          );
        }
      });
    }

    const sessionId = this.subSessionId;
    const attemptId = this.subAttemptId;
    const pc = this.subPc;

    try {
      await this.queue.enqueue(sessionId, attemptId, async () => {
        for (let pass = 0; pass < 3; pass += 1) {
          const res = await this.apiJson<SubscribeSyncResponse>(
            `/api/v1/rooms/${this.roomId}/media/subscribe/tracks`,
            {
              method: "POST",
              body: JSON.stringify({
                sessionId,
                ...(preferredRid ? { preferredRid } : {}),
              }),
            },
          );

          this.midMapping.clear();
          const activeMids = new Set<string>();
          for (const mapped of res.subscribedTracks) {
            this.midMapping.set(mapped.mid, mapped);
            activeMids.add(mapped.mid);
          }

          let pruned = false;
          for (const [trackId, entry] of this.remoteEntries) {
            if (entry.mid && !activeMids.has(entry.mid)) {
              this.remoteEntries.delete(trackId);
              pruned = true;
            }
          }
          if (pruned || res.delta.added > 0 || res.delta.removed > 0) {
            this.emitRemoteEntries();
          }

          if (!res.sfu) {
            break;
          }

          if (res.sfu.requiresImmediateRenegotiation && res.sfu.sessionDescription) {
            await pc.setRemoteDescription(new RTCSessionDescription(res.sfu.sessionDescription));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await this.apiJson(
              `/api/v1/rooms/${this.roomId}/media/sessions/${sessionId}/renegotiate`,
              {
                method: "PUT",
                body: JSON.stringify({ answerSdp: answer.sdp ?? "" }),
              },
            );
            this.callbacks.onLog(
              `[subPC] Delta sync (+${res.delta.added}/-${res.delta.removed}/~${res.delta.updated})`,
            );
          } else {
            break;
          }
        }
      });
    } catch (err) {
      const typed = err as { status?: number; code?: string };
      if (
        recoveryAttempt < 1 &&
        (typed.status === 410 ||
          typed.code === "SFU_SESSION_EXPIRED" ||
          typed.code === "SFU_NEGOTIATION_DESYNC" ||
          typed.code === "RENEGOTIATION_PENDING")
      ) {
        this.callbacks.onLog(`[subPC] Recovering stale session (${typed.code ?? typed.status})`);
        this.resetSubSession();
        await this.syncSubscriptions(preferredRid, recoveryAttempt + 1);
        return;
      }
      throw err;
    }

    this.startStatsPolling();
  }

  async stopPublishing(options?: { releaseLocalStream?: boolean }): Promise<void> {
    const releaseLocal = options?.releaseLocalStream ?? true;
    if (this.pubSessionId) {
      const oldSessionId = this.pubSessionId;
      this.queue.invalidate(oldSessionId);
      this.pubSessionId = null;
      void this.apiJson(`/api/v1/rooms/${this.roomId}/media/sessions/${oldSessionId}`, {
        method: "DELETE",
      }).catch(() => undefined);
    }
    this.pubAttemptId += 1;
    if (this.pubPc) {
      this.pubPc.close();
      this.pubPc = null;
    }
    if (releaseLocal && this.localStream) {
      this.publishingUserId = null;
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
      this.callbacks.onLocalStreamUrl(null);
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    if (this.statsTimer) {
      clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    await this.stopPublishing({ releaseLocalStream: true });
    this.resetSubSession();
  }
}
