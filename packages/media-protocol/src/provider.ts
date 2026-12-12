import type {
  IceServerConfig,
  SfuNegotiationResponse,
  SfuTrackSpec,
} from "@tiktok-live/shared-types";

export interface SfuSessionTrackInfo {
  location: "local" | "remote";
  sessionId?: string;
  trackName: string;
  mid: string;
  status: "active" | "inactive" | "initializing";
}

export interface SfuSessionSnapshot {
  tracks: SfuSessionTrackInfo[];
}

export interface TrackCloseResult {
  mid: string;
  errorCode?: string;
  errorDescription?: string;
}

export interface MediaTransportProvider {
  createSession(correlationId?: string): Promise<{ sessionId: string }>;
  publishTracks(input: {
    sessionId: string;
    offerSdp: string;
    tracks: Array<{ trackName: string; mid: string }>;
  }): Promise<SfuNegotiationResponse>;
  subscribeTracks(input: {
    sessionId: string;
    tracks: Array<
      Pick<SfuTrackSpec, "sessionId" | "trackName" | "simulcast">
    >;
  }): Promise<SfuNegotiationResponse>;
  updateTracks(input: {
    sessionId: string;
    tracks: Array<{ mid: string; preferredRid?: string }>;
  }): Promise<SfuNegotiationResponse>;
  renegotiate(input: {
    sessionId: string;
    answerSdp: string;
  }): Promise<{ ok: boolean; errorCode?: string; errorDescription?: string }>;
  closeTracks(input: {
    sessionId: string;
    mids: string[];
    force?: boolean;
  }): Promise<{
    requiresImmediateRenegotiation: boolean;
    sessionDescription?: { type: "offer" | "answer"; sdp: string };
    tracks: TrackCloseResult[];
  }>;
  inspectSession(sessionId: string): Promise<SfuSessionSnapshot | null>;
  generateIceServers(ttlSeconds: number): Promise<IceServerConfig[]>;
}
