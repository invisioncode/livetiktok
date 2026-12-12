import type {
  MediaTransportProvider,
  SfuSessionSnapshot,
  TrackCloseResult,
} from "@tiktok-live/media-protocol";
import type {
  IceServerConfig,
  SfuNegotiationResponse,
  SfuTrackSpec,
} from "@tiktok-live/shared-types";

const SFU_BASE_URL = "https://rtc.live.cloudflare.com/v1";

export class SfuProviderError extends Error {
  readonly status: number;
  readonly errorCode: string;

  constructor(status: number, errorCode: string, message: string) {
    super(message);
    this.name = "SfuProviderError";
    this.status = status;
    this.errorCode = errorCode;
  }
}

export interface CloudflareSfuConfig {
  appId: string;
  appSecret: string;
  turnKeyId?: string;
  turnApiToken?: string;
  fetchImpl?: typeof fetch;
}

export class CloudflareRealtimeSfuProvider implements MediaTransportProvider {
  private readonly appId: string;
  private readonly appSecret: string;
  private readonly turnKeyId: string | undefined;
  private readonly turnApiToken: string | undefined;
  private readonly fetchFn: typeof fetch;

  constructor(config: CloudflareSfuConfig) {
    if (!config.appId || !config.appSecret) {
      throw new SfuProviderError(500, "sfu_misconfigured", "SFU app credentials are not configured");
    }
    this.appId = config.appId;
    this.appSecret = config.appSecret;
    this.turnKeyId = config.turnKeyId;
    this.turnApiToken = config.turnApiToken;
    this.fetchFn = config.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  private async requestSfu<T>(
    path: string,
    init: { method: "GET" | "POST" | "PUT"; body?: unknown },
  ): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.appSecret}`,
    };
    const fetchInit: RequestInit = {
      method: init.method,
      headers,
    };

    if (init.body !== undefined) {
      headers["Content-Type"] = "application/json";
      fetchInit.body = JSON.stringify(init.body);
    }

    const response = await this.fetchFn(`${SFU_BASE_URL}${path}`, fetchInit);
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    if (text) {
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        throw new SfuProviderError(
          response.status || 502,
          "sfu_invalid_json",
          `SFU returned non-JSON response (HTTP ${response.status})`,
        );
      }
    }

    if (!response.ok) {
      const errorCode =
        typeof parsed.errorCode === "string" ? parsed.errorCode : `sfu_http_${response.status}`;
      const errorDesc =
        typeof parsed.errorDescription === "string"
          ? parsed.errorDescription
          : `SFU request failed with HTTP ${response.status}`;
      throw new SfuProviderError(response.status, errorCode, errorDesc);
    }

    return parsed as T;
  }

  async createSession(correlationId?: string): Promise<{ sessionId: string }> {
    const qs = correlationId ? `?correlationId=${encodeURIComponent(correlationId)}` : "";
    // Cloudflare Realtime SFU requires POST /sessions/new with NO JSON request body.
    const res = await this.requestSfu<{ sessionId?: string }>(
      `/apps/${this.appId}/sessions/new${qs}`,
      { method: "POST" },
    );
    if (!res.sessionId) {
      throw new SfuProviderError(502, "sfu_missing_session_id", "SFU omitted sessionId");
    }
    return { sessionId: res.sessionId };
  }

  async publishTracks(input: {
    sessionId: string;
    offerSdp: string;
    tracks: Array<{ trackName: string; mid: string }>;
  }): Promise<SfuNegotiationResponse> {
    if (input.tracks.length === 0 || input.tracks.length > 64) {
      throw new SfuProviderError(400, "invalid_params", "tracks must contain 1..64 entries");
    }
    return this.requestSfu<SfuNegotiationResponse>(
      `/apps/${this.appId}/sessions/${encodeURIComponent(input.sessionId)}/tracks/new`,
      {
        method: "POST",
        body: {
          sessionDescription: {
            type: "offer",
            sdp: input.offerSdp,
          },
          tracks: input.tracks.map((t) => ({
            location: "local",
            trackName: t.trackName,
            mid: t.mid,
          })),
        },
      },
    );
  }

  async subscribeTracks(input: {
    sessionId: string;
    tracks: Array<Pick<SfuTrackSpec, "sessionId" | "trackName" | "simulcast">>;
  }): Promise<SfuNegotiationResponse> {
    if (input.tracks.length === 0 || input.tracks.length > 64) {
      throw new SfuProviderError(400, "invalid_params", "tracks must contain 1..64 entries");
    }
    return this.requestSfu<SfuNegotiationResponse>(
      `/apps/${this.appId}/sessions/${encodeURIComponent(input.sessionId)}/tracks/new`,
      {
        method: "POST",
        body: {
          tracks: input.tracks.map((t) => ({
            location: "remote",
            sessionId: t.sessionId,
            trackName: t.trackName,
            ...(t.simulcast ? { simulcast: t.simulcast } : {}),
          })),
        },
      },
    );
  }

  async updateTracks(input: {
    sessionId: string;
    tracks: Array<{ mid: string; preferredRid?: string }>;
  }): Promise<SfuNegotiationResponse> {
    return this.requestSfu<SfuNegotiationResponse>(
      `/apps/${this.appId}/sessions/${encodeURIComponent(input.sessionId)}/tracks/update`,
      {
        method: "PUT",
        body: {
          tracks: input.tracks.map((t) => ({
            mid: t.mid,
            ...(t.preferredRid
              ? {
                  simulcast: {
                    preferredRid: t.preferredRid,
                    priorityOrdering: "asciibetical",
                    ridNotAvailable: "asciibetical",
                  },
                }
              : {}),
          })),
        },
      },
    );
  }

  async renegotiate(input: {
    sessionId: string;
    answerSdp: string;
  }): Promise<{ ok: boolean; errorCode?: string; errorDescription?: string }> {
    const res = await this.requestSfu<{ errorCode?: string; errorDescription?: string }>(
      `/apps/${this.appId}/sessions/${encodeURIComponent(input.sessionId)}/renegotiate`,
      {
        method: "PUT",
        body: {
          sessionDescription: {
            type: "answer",
            sdp: input.answerSdp,
          },
        },
      },
    );
    return {
      ok: !res.errorCode,
      ...(res.errorCode ? { errorCode: res.errorCode } : {}),
      ...(res.errorDescription ? { errorDescription: res.errorDescription } : {}),
    };
  }

  async closeTracks(input: {
    sessionId: string;
    mids: string[];
    force?: boolean;
  }): Promise<{
    requiresImmediateRenegotiation: boolean;
    sessionDescription?: { type: "offer" | "answer"; sdp: string };
    tracks: TrackCloseResult[];
  }> {
    if (input.mids.length === 0) {
      return { requiresImmediateRenegotiation: false, tracks: [] };
    }
    return this.requestSfu(
      `/apps/${this.appId}/sessions/${encodeURIComponent(input.sessionId)}/tracks/close`,
      {
        method: "PUT",
        body: {
          tracks: input.mids.map((mid) => ({ mid })),
          force: input.force ?? true,
        },
      },
    );
  }

  async inspectSession(sessionId: string): Promise<SfuSessionSnapshot | null> {
    try {
      return await this.requestSfu<SfuSessionSnapshot>(
        `/apps/${this.appId}/sessions/${encodeURIComponent(sessionId)}`,
        { method: "GET" },
      );
    } catch (err) {
      if (err instanceof SfuProviderError && err.status === 410) {
        return null;
      }
      throw err;
    }
  }

  async generateIceServers(ttlSeconds = 3600): Promise<IceServerConfig[]> {
    if (!this.turnKeyId || !this.turnApiToken) {
      return [{ urls: ["stun:stun.cloudflare.com:3478"] }];
    }

    const boundedTtl = Math.max(60, Math.min(86400, ttlSeconds));
    const response = await this.fetchFn(
      `${SFU_BASE_URL}/turn/keys/${encodeURIComponent(this.turnKeyId)}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.turnApiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ttl: boundedTtl }),
      },
    );

    if (!response.ok) {
      throw new SfuProviderError(
        response.status,
        "turn_credentials_failed",
        `TURN credential request failed with HTTP ${response.status}`,
      );
    }

    const data = (await response.json()) as { iceServers?: IceServerConfig[] };
    return data.iceServers ?? [{ urls: ["stun:stun.cloudflare.com:3478"] }];
  }
}
