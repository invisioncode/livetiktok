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

export interface RemoteMediaStreamEntry {
  trackId: string;
  mid?: string | undefined;
  kind: "audio" | "video";
  stream: MediaStream;
}

export interface BrowserClientCallbacks {
  onLocalStream: (stream: MediaStream | null) => void;
  onRemoteStreamsChanged: (entries: RemoteMediaStreamEntry[]) => void;
  onStats: (pubStats: NormalizedMediaStats | null, subStats: NormalizedMediaStats | null) => void;
  onLog: (line: string) => void;
}

export class BrowserWebRtcClient {
  private readonly queue = new SerializedSessionQueue();
  private readonly apiBaseUrl: string;
  private readonly roomId: string;
  private readonly roomToken: string;
  private readonly callbacks: BrowserClientCallbacks;

  private pubPc: RTCPeerConnection | null = null;
  private subPc: RTCPeerConnection | null = null;
  private pubSessionId: string | null = null;
  private subSessionId: string | null = null;
  private pubAttemptId = 0;
  private subAttemptId = 0;
  private localStream: MediaStream | null = null;
  private remoteEntries = new Map<string, RemoteMediaStreamEntry>();
  private subscribedKeySet = new Set<string>();
  private statsTimer: number | null = null;

  constructor(input: {
    apiBaseUrl: string;
    roomId: string;
    roomToken: string;
    callbacks: BrowserClientCallbacks;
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
        ...(init?.headers ?? {}),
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

  private async fetchIceServers(): Promise<RTCIceServer[]> {
    const res = await this.apiJson<{ iceServers: IceServerConfig[] }>(
      `/api/v1/rooms/${this.roomId}/media/ice-servers`,
      { method: "POST" },
    );
    return res.iceServers;
  }

  startStatsLoop(): void {
    if (this.statsTimer !== null) return;
    this.statsTimer = window.setInterval(async () => {
      try {
        const pubStats = this.pubPc
          ? normalizeRtcStats(await this.pubPc.getStats())
          : null;
        const subStats = this.subPc
          ? normalizeRtcStats(await this.subPc.getStats())
          : null;
        this.callbacks.onStats(pubStats, subStats);
      } catch {
        // Ignore transient stats errors during teardown
      }
    }, 2000);
  }

  async startPublishing(userId: string): Promise<void> {
    const iceServers = await this.fetchIceServers();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } },
    });
    this.localStream = stream;
    this.callbacks.onLocalStream(stream);

    const { sessionId } = await this.apiJson<{ sessionId: string }>(
      `/api/v1/rooms/${this.roomId}/media/publish/session`,
      { method: "POST" },
    );

    const attemptId = this.queue.beginAttempt(sessionId);
    this.pubAttemptId = attemptId;
    this.pubSessionId = sessionId;

    await this.queue.enqueue(sessionId, attemptId, async () => {
      const pc = new RTCPeerConnection({ iceServers, bundlePolicy: "max-bundle" });
      this.pubPc = pc;
      pc.oniceconnectionstatechange = () => {
        this.callbacks.onLog(`[pubPC] iceConnectionState=${pc.iceConnectionState}`);
      };

      const tracksMeta: Array<{ trackName: string; mid: string; kind: "audio" | "video"; rids: string[] }> = [];
      const transceivers: Array<{ transceiver: RTCRtpTransceiver; kind: "audio" | "video" }> = [];
      for (const track of stream.getTracks()) {
        const kind = track.kind === "audio" ? "audio" : "video";
        const transceiver = pc.addTransceiver(track, { direction: "sendonly" });
        transceivers.push({ transceiver, kind });
      }

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      for (const item of transceivers) {
        const mid = item.transceiver.mid ?? String(tracksMeta.length);
        tracksMeta.push({
          trackName: `${userId}-${item.kind}`,
          mid,
          kind: item.kind,
          rids: [],
        });
      }

      const res = await this.apiJson<{
        sfu: SfuNegotiationResponse;
        committedCount: number;
      }>(`/api/v1/rooms/${this.roomId}/media/publish/tracks`, {
        method: "POST",
        body: JSON.stringify({
          sessionId,
          offerSdp: offer.sdp ?? "",
          tracks: tracksMeta,
        }),
      });

      if (res.sfu.sessionDescription) {
        await pc.setRemoteDescription(res.sfu.sessionDescription);
      }
      this.callbacks.onLog(
        `[pubPC] Published ${res.committedCount} tracks on session ${sessionId}`,
      );
    });
    this.startStatsLoop();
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

      const pc = new RTCPeerConnection({ iceServers, bundlePolicy: "max-bundle" });
      this.subPc = pc;
      pc.ontrack = (ev) => {
        const stream = ev.streams[0] ?? new MediaStream([ev.track]);
        const entry: RemoteMediaStreamEntry = {
          trackId: ev.track.id,
          mid: ev.transceiver?.mid ?? undefined,
          kind: ev.track.kind === "audio" ? "audio" : "video",
          stream,
        };
        this.remoteEntries.set(ev.track.id, entry);
        ev.track.onended = () => {
          this.remoteEntries.delete(ev.track.id);
          this.callbacks.onRemoteStreamsChanged(Array.from(this.remoteEntries.values()));
        };
        this.callbacks.onRemoteStreamsChanged(Array.from(this.remoteEntries.values()));
      };
      pc.oniceconnectionstatechange = () => {
        this.callbacks.onLog(`[subPC] iceConnectionState=${pc.iceConnectionState}`);
      };
    }

    const sessionId = this.subSessionId;
    const attemptId = this.subAttemptId;
    const pc = this.subPc;

    await this.queue.enqueue(sessionId, attemptId, async () => {
      for (let pass = 0; pass < 3; pass += 1) {
        const res = await this.apiJson<SubscribeSyncResponse>(
          `/api/v1/rooms/${this.roomId}/media/subscribe/tracks`,
          {
            method: "POST",
            body: JSON.stringify({ sessionId }),
          },
        );

        const activeMids = new Set<string>(res.subscribedTracks.map((t: SubscribedTrackMapping) => t.mid));
        let changed = false;
        for (const [trackId, entry] of this.remoteEntries) {
          const mid = (entry as RemoteMediaStreamEntry & { mid?: string }).mid;
          if (mid && !activeMids.has(mid)) {
            this.remoteEntries.delete(trackId);
            changed = true;
          }
        }
        if (changed) {
          this.callbacks.onRemoteStreamsChanged(Array.from(this.remoteEntries.values()));
        }

        const currentKeys = new Set(
          res.authorizedTracks.map((t) => `${t.publisherSessionId}:${t.trackName}`),
        );
        this.subscribedKeySet = currentKeys;

        if (!res.sfu) {
          return;
        }

        if (res.sfu.requiresImmediateRenegotiation && res.sfu.sessionDescription) {
          await pc.setRemoteDescription(res.sfu.sessionDescription);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await this.apiJson(`/api/v1/rooms/${this.roomId}/media/sessions/${sessionId}/renegotiate`, {
            method: "PUT",
            body: JSON.stringify({ answerSdp: answer.sdp ?? "" }),
          });
          this.callbacks.onLog(
            `[subPC] Delta sync (+${res.delta.added}/-${res.delta.removed}/~${res.delta.updated})`,
          );
        } else {
          return;
        }
      }
    });
    this.startStatsLoop();
  }

  async stopPublishing(): Promise<void> {
    if (this.pubSessionId) {
      this.queue.invalidate(this.pubSessionId);
    }
    this.pubSessionId = null;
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
    this.callbacks.onLocalStream(null);
  }

  async dispose(): Promise<void> {
    if (this.statsTimer !== null) {
      window.clearInterval(this.statsTimer);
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
    this.subscribedKeySet.clear();
    this.callbacks.onRemoteStreamsChanged([]);
  }
}
