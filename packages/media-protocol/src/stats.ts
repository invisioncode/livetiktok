export interface NormalizedMediaStats {
  timestamp: number;
  bytesSent: number;
  bytesReceived: number;
  packetsLost: number;
  framesPerSecond: number | null;
  framesDecoded: number;
  framesDropped: number;
  roundTripTimeMs: number | null;
  candidatePairType: string | null;
}

interface RawStatRecord {
  type?: string;
  kind?: string;
  mediaType?: string;
  state?: string;
  selected?: boolean;
  bytesSent?: number;
  bytesReceived?: number;
  packetsLost?: number;
  framesPerSecond?: number;
  framesDecoded?: number;
  framesDropped?: number;
  currentRoundTripTime?: number;
  localCandidateType?: string;
  remoteCandidateType?: string;
}

export function normalizeRtcStats(
  entries: Iterable<[string, RawStatRecord] | RawStatRecord>,
  now = Date.now(),
): NormalizedMediaStats {
  let bytesSent = 0;
  let bytesReceived = 0;
  let packetsLost = 0;
  let framesPerSecond: number | null = null;
  let framesDecoded = 0;
  let framesDropped = 0;
  let roundTripTimeMs: number | null = null;
  let candidatePairType: string | null = null;

  for (const item of entries) {
    const stat = Array.isArray(item) ? item[1] : item;
    if (!stat || typeof stat !== "object") continue;

    if (stat.type === "outbound-rtp") {
      bytesSent += stat.bytesSent ?? 0;
      if ((stat.kind === "video" || stat.mediaType === "video") && typeof stat.framesPerSecond === "number") {
        framesPerSecond = stat.framesPerSecond;
      }
    } else if (stat.type === "inbound-rtp") {
      bytesReceived += stat.bytesReceived ?? 0;
      packetsLost += stat.packetsLost ?? 0;
      framesDecoded += stat.framesDecoded ?? 0;
      framesDropped += stat.framesDropped ?? 0;
      if ((stat.kind === "video" || stat.mediaType === "video") && typeof stat.framesPerSecond === "number") {
        framesPerSecond = stat.framesPerSecond;
      }
    } else if (stat.type === "candidate-pair" && (stat.selected || stat.state === "succeeded")) {
      if (typeof stat.currentRoundTripTime === "number") {
        roundTripTimeMs = Math.round(stat.currentRoundTripTime * 1000);
      }
      if (stat.localCandidateType || stat.remoteCandidateType) {
        candidatePairType = `${stat.localCandidateType ?? "?"}->${stat.remoteCandidateType ?? "?"}`;
      }
    }
  }

  return {
    timestamp: now,
    bytesSent,
    bytesReceived,
    packetsLost,
    framesPerSecond,
    framesDecoded,
    framesDropped,
    roundTripTimeMs,
    candidatePairType,
  };
}
