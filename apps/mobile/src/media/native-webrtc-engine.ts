import {
  SerializedSessionQueue,
  normalizeRtcStats,
  type NormalizedMediaStats,
} from "@tiktok-live/media-protocol";
import type { IceServerConfig, SfuNegotiationResponse } from "@tiktok-live/shared-types";
import {
  MediaStream,
  RTCPeerConnection,
  RTCSessionDescription,
  mediaDevices,
} from "react-native-webrtc";

export interface NativeRemoteStreamEntry {
  trackId: string;
  kind: "audio" | "video";
  streamUrl: string;
  webStream?: unknown;
}

export interface NativeEngineCallbacks {
  onLocalStreamUrl: (url: string | null, webStream?: unknown) => void;
  onRemoteStreamsChanged: (entries: NativeRemoteStreamEntry[]) => void;
  onStats: (pubStats: NormalizedMediaStats | null, subStats: NormalizedMediaStats | null) => void;
  onLog: (line: string) => void;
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
  private localStream: MediaStream | null = null;
  private remoteEntries = new Map<string, NativeRemoteStreamEntry>();
  private subscribedKeys = new Set<string>();
  private statsTimer: ReturnType<typeof setInterval> | null = null;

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
      throw new Error(`${errObj?.code ?? res.status}: ${errObj?.message ?? "Request failed"}`);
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

  private startStatsPolling(): void {
    if (this.statsTimer) return;
    this.statsTimer = setInterval(async () => {
      try {
        const pubStats = this.pubPc
          ? normalizeRtcStats((await this.pubPc.getStats()) as unknown as Iterable<[string, Record<string, unknown>]>)
          : null;
        const subStats = this.subPc
          ? normalizeRtcStats((await this.subPc.getStats()) as unknown as Iterable<[string, Record<string, unknown>]>)
          : null;
        this.callbacks.onStats(pubStats, subStats);
      } catch {
        // Ignore transient errors while closing PeerConnections
      }
    }, 2500);
  }

  async startPublishing(userId: string): Promise<void> {
    const iceServers = await this.fetchIceServers();
    const stream = (await mediaDevices.getUserMedia({
      audio: true,
      video: {
        width: 540,
        height: 960,
        frameRate: 24,
        facingMode: "user",
      },
    })) as MediaStream;

    this.localStream = stream;
    this.callbacks.onLocalStreamUrl(stream.toURL());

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

  async syncSubscriptions(): Promise<void> {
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
        this.remoteEntries.set(ev.track.id, {
          trackId: ev.track.id,
          kind,
          streamUrl: stream.toURL(),
        });
        this.callbacks.onRemoteStreamsChanged(Array.from(this.remoteEntries.values()));
      });
    }

    const sessionId = this.subSessionId;
    const attemptId = this.subAttemptId;
    const pc = this.subPc;

    await this.queue.enqueue(sessionId, attemptId, async () => {
      const res = await this.apiJson<{
        authorizedTracks: Array<{ publisherSessionId: string; trackName: string }>;
        sfu: SfuNegotiationResponse | null;
      }>(`/api/v1/rooms/${this.roomId}/media/subscribe/tracks`, {
        method: "POST",
        body: JSON.stringify({ sessionId }),
      });

      const nextKeys = new Set(
        res.authorizedTracks.map((t) => `${t.publisherSessionId}:${t.trackName}`),
      );
      if (
        nextKeys.size === this.subscribedKeys.size &&
        Array.from(nextKeys).every((k) => this.subscribedKeys.has(k))
      ) {
        return;
      }
      this.subscribedKeys = nextKeys;

      if (res.sfu?.requiresImmediateRenegotiation && res.sfu.sessionDescription) {
        await pc.setRemoteDescription(new RTCSessionDescription(res.sfu.sessionDescription));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await this.apiJson(`/api/v1/rooms/${this.roomId}/media/sessions/${sessionId}/renegotiate`, {
          method: "PUT",
          body: JSON.stringify({ answerSdp: answer.sdp ?? "" }),
        });
        this.callbacks.onLog(
          `[subPC] Subscribed & renegotiated ${res.authorizedTracks.length} authorized tracks`,
        );
      }
    });

    this.startStatsPolling();
  }

  async stopPublishing(): Promise<void> {
    if (this.pubSessionId) {
      this.queue.invalidate(this.pubSessionId);
      this.pubSessionId = null;
    }
    this.pubAttemptId += 1;
    if (this.pubPc) {
      this.pubPc.close();
      this.pubPc = null;
    }
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
    this.callbacks.onLocalStreamUrl(null);
  }

  async dispose(): Promise<void> {
    if (this.statsTimer) {
      clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    await this.stopPublishing();
    if (this.subSessionId) {
      this.queue.invalidate(this.subSessionId);
      this.subSessionId = null;
    }
    if (this.subPc) {
      this.subPc.close();
      this.subPc = null;
    }
    this.remoteEntries.clear();
    this.subscribedKeys.clear();
    this.callbacks.onRemoteStreamsChanged([]);
  }
}
