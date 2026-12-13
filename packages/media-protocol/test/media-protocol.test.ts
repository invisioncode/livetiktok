import { describe, expect, it } from "vitest";
import { validatePublicApiBaseUrl, type MediaPublication } from "@tiktok-live/shared-types";
import {
  SerializedSessionQueue,
  StaleAttemptError,
  computeSubscriptionDelta,
  normalizeRtcStats,
  resolveAuthorizedTracks,
} from "../src/index.js";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("SerializedSessionQueue", () => {
  it("executes concurrent operations on the same sessionId strictly serially", async () => {
    const queue = new SerializedSessionQueue();
    const attempt = queue.beginAttempt("sess-1");
    let active = 0;
    let maxConcurrent = 0;
    const order: string[] = [];

    const tasks = ["t1", "t2", "t3"].map((label, idx) =>
      queue.enqueue("sess-1", attempt, async () => {
        active += 1;
        maxConcurrent = Math.max(maxConcurrent, active);
        await delay(15 - idx * 4);
        order.push(label);
        active -= 1;
        return label;
      }),
    );

    const results = await Promise.all(tasks);
    expect(results).toEqual(["t1", "t2", "t3"]);
    expect(order).toEqual(["t1", "t2", "t3"]);
    expect(maxConcurrent).toBe(1);
  });

  it("allows independent sessionIds to run concurrently", async () => {
    const queue = new SerializedSessionQueue();
    const a1 = queue.beginAttempt("sess-a");
    const a2 = queue.beginAttempt("sess-b");
    let concurrent = 0;
    let peak = 0;

    await Promise.all([
      queue.enqueue("sess-a", a1, async () => {
        concurrent += 1;
        peak = Math.max(peak, concurrent);
        await delay(25);
        concurrent -= 1;
      }),
      queue.enqueue("sess-b", a2, async () => {
        concurrent += 1;
        peak = Math.max(peak, concurrent);
        await delay(25);
        concurrent -= 1;
      }),
    ]);

    expect(peak).toBe(2);
  });

  it("rejects stale attempt operations after session replacement", async () => {
    const queue = new SerializedSessionQueue();
    const oldAttempt = queue.beginAttempt("sess-1");

    const first = queue.enqueue("sess-1", oldAttempt, async () => {
      await delay(20);
      return "old-done";
    });
    const staleQueued = queue.enqueue("sess-1", oldAttempt, async () => "should-not-run");

    const newAttempt = queue.beginAttempt("sess-1");
    expect(newAttempt).toBe(oldAttempt + 1);

    await expect(first).rejects.toBeInstanceOf(StaleAttemptError);
    await expect(staleQueued).rejects.toBeInstanceOf(StaleAttemptError);
  });
});

describe("resolveAuthorizedTracks", () => {
  const pubs: MediaPublication[] = [
    {
      id: "p1",
      user_id: "host-1",
      pub_session_id: "sfu-host",
      track_name: "host-cam",
      kind: "video",
      mid: "0",
      status: "active",
      rids: ["f", "h"],
      updated_at: 1,
    },
    {
      id: "p2",
      user_id: "host-1",
      pub_session_id: "sfu-host",
      track_name: "host-mic",
      kind: "audio",
      mid: "1",
      status: "active",
      rids: [],
      updated_at: 1,
    },
    {
      id: "p3",
      user_id: "guest-1",
      pub_session_id: "sfu-g1",
      track_name: "g1-cam",
      kind: "video",
      mid: "0",
      status: "active",
      rids: ["h"],
      updated_at: 1,
    },
    {
      id: "p4",
      user_id: "guest-2",
      pub_session_id: "sfu-g2",
      track_name: "g2-cam",
      kind: "video",
      mid: "0",
      status: "active",
      rids: [],
      updated_at: 1,
    },
    {
      id: "p5",
      user_id: "guest-2",
      pub_session_id: "sfu-g2",
      track_name: "g2-mic",
      kind: "audio",
      mid: "1",
      status: "active",
      rids: [],
      updated_at: 1,
    },
    {
      id: "p6",
      user_id: "guest-3",
      pub_session_id: "sfu-g3",
      track_name: "g3-cam-old",
      kind: "video",
      mid: "0",
      status: "inactive",
      rids: [],
      updated_at: 1,
    },
  ];

  it("enforces HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO for VIEWER", () => {
    const tracks = resolveAuthorizedTracks({
      viewerRole: "VIEWER",
      viewerUserId: "viewer-1",
      hostUserId: "host-1",
      activeSpeakerUserId: "guest-1",
      policy: "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO",
      publications: pubs,
      preferredRid: "h",
    });

    expect(tracks.map((t) => t.trackName)).toEqual([
      "host-cam",
      "host-mic",
      "g1-cam",
      "g2-mic",
    ]);
    expect(tracks[0]?.simulcast?.preferredRid).toBe("h");
  });

  it("enforces AUDIO_ONLY for VIEWER", () => {
    const tracks = resolveAuthorizedTracks({
      viewerRole: "VIEWER",
      viewerUserId: "viewer-1",
      hostUserId: "host-1",
      activeSpeakerUserId: "guest-1",
      policy: "AUDIO_ONLY",
      publications: pubs,
    });
    expect(tracks.map((t) => t.trackName)).toEqual(["host-mic", "g2-mic"]);
  });

  it("allows ALL_STAGE_VIDEO for VIEWER when explicitly configured", () => {
    const tracks = resolveAuthorizedTracks({
      viewerRole: "VIEWER",
      viewerUserId: "viewer-1",
      hostUserId: "host-1",
      activeSpeakerUserId: null,
      policy: "ALL_STAGE_VIDEO",
      publications: pubs,
    });
    expect(tracks.map((t) => t.trackName)).toEqual([
      "host-cam",
      "host-mic",
      "g1-cam",
      "g2-cam",
      "g2-mic",
    ]);
  });

  it("returns all other stage tracks for STAGE GUEST excluding own tracks", () => {
    const tracks = resolveAuthorizedTracks({
      viewerRole: "GUEST",
      viewerUserId: "guest-1",
      hostUserId: "host-1",
      activeSpeakerUserId: "guest-1",
      policy: "AUDIO_ONLY",
      publications: pubs,
    });
    expect(tracks.map((t) => t.trackName)).toEqual([
      "host-cam",
      "host-mic",
      "g2-cam",
      "g2-mic",
    ]);
  });
});

describe("normalizeRtcStats", () => {
  it("aggregates outbound, inbound, and selected candidate pair metrics", () => {
    const stats = normalizeRtcStats(
      [
        { type: "outbound-rtp", kind: "video", bytesSent: 12000, framesPerSecond: 24 },
        { type: "inbound-rtp", kind: "video", bytesReceived: 34000, packetsLost: 2, framesDecoded: 120, framesDropped: 1, framesPerSecond: 30 },
        { type: "candidate-pair", selected: true, currentRoundTripTime: 0.042, localCandidateType: "srflx", remoteCandidateType: "host" },
      ],
      1000,
    );

    expect(stats).toEqual({
      timestamp: 1000,
      bytesSent: 12000,
      bytesReceived: 34000,
      packetsLost: 2,
      framesPerSecond: 30,
      framesDecoded: 120,
      framesDropped: 1,
      roundTripTimeMs: 42,
      candidatePairType: "srflx->host",
    });
  });
});

describe("computeSubscriptionDelta", () => {
  it("computes adds, removals, and RID updates without duplicating unchanged tracks", () => {
    const delta = computeSubscriptionDelta(
      [
        {
          publisherUserId: "host-1",
          publisherSessionId: "sfu-host",
          trackName: "host-cam",
          kind: "video",
          simulcast: { preferredRid: "h", priorityOrdering: "asciibetical", ridNotAvailable: "asciibetical" },
        },
        {
          publisherUserId: "guest-2",
          publisherSessionId: "sfu-g2",
          trackName: "g2-mic",
          kind: "audio",
        },
      ],
      [
        {
          publisherSessionId: "sfu-host",
          trackName: "host-cam",
          mid: "0",
          kind: "video",
          preferredRid: "l",
        },
        {
          publisherSessionId: "sfu-g1",
          trackName: "g1-cam",
          mid: "1",
          kind: "video",
          preferredRid: null,
        },
      ],
    );

    expect(delta.toAdd.map((t) => t.trackName)).toEqual(["g2-mic"]);
    expect(delta.toRemove.map((t) => t.mid)).toEqual(["1"]);
    expect(delta.toUpdate).toEqual([{ mid: "0", preferredRid: "h" }]);
  });
});

describe("validatePublicApiBaseUrl", () => {
  it("allows localhost fallback in development but rejects missing, localhost, HTTP, and placeholder URLs in staging/production", () => {
    expect(validatePublicApiBaseUrl(undefined, "development")).toEqual({
      valid: true,
      normalizedUrl: "http://localhost:8787",
      error: null,
    });
    expect(validatePublicApiBaseUrl(undefined, "production").valid).toBe(false);
    expect(validatePublicApiBaseUrl("http://localhost:8787", "production").valid).toBe(false);
    expect(validatePublicApiBaseUrl("http://api.livetiktok.com", "staging").valid).toBe(false);
    expect(validatePublicApiBaseUrl("https://api.livetiktok.example", "production").valid).toBe(false);
    expect(validatePublicApiBaseUrl("https://api.livetiktok.app/", "production")).toEqual({
      valid: true,
      normalizedUrl: "https://api.livetiktok.app",
      error: null,
    });
  });
});
