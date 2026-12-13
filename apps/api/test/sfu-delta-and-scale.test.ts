import { SELF } from "cloudflare:test";
import type { SubscribeSyncResponse } from "@tiktok-live/shared-types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoom, getDevToken, joinRoom, mockSfuFetch, publishSampleStageMedia } from "./helpers.js";

describe("Phase 1 SFU delta sync, renegotiation lock & 1+5 / 20-viewer multi-room scale", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses delta subscriptions (0 redundant calls), enforces RENEGOTIATION_PENDING lock, and closes removed tracks", async () => {
    let sessionSeq = 0;
    let subscribeCalls = 0;
    let closeCalls = 0;
    let lastClosedMids: string[] = [];
    const midCounters = new Map<string, number>();

    mockSfuFetch((url, init) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (method === "POST" && /\/sessions\/new/.test(url)) {
        sessionSeq += 1;
        return new Response(JSON.stringify({ sessionId: `sfu-delta-${sessionSeq}` }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (method === "POST" && /\/tracks\/new/.test(url)) {
        const sessMatch = url.match(/\/sessions\/([^/]+)\/tracks\/new/);
        const sessId = sessMatch?.[1] ?? "default";
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          tracks?: Array<{ location: string; trackName: string; mid?: string }>;
        };
        const isRemote = body.tracks?.[0]?.location === "remote";
        if (isRemote) subscribeCalls += 1;
        return new Response(
          JSON.stringify({
            requiresImmediateRenegotiation: isRemote,
            sessionDescription: { type: isRemote ? "offer" : "answer", sdp: "v=0\r\n" },
            tracks: (body.tracks ?? []).map((t) => {
              const nextMid = midCounters.get(sessId) ?? 0;
              midCounters.set(sessId, nextMid + 1);
              return {
                location: t.location,
                trackName: t.trackName,
                mid: t.mid ?? String(nextMid),
              };
            }),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (method === "PUT" && /\/tracks\/close$/.test(url)) {
        closeCalls += 1;
        const body = JSON.parse(String(init?.body ?? "{}")) as { tracks?: Array<{ mid: string }> };
        lastClosedMids = (body.tracks ?? []).map((t) => t.mid);
        return new Response(
          JSON.stringify({
            requiresImmediateRenegotiation: false,
            tracks: lastClosedMids.map((mid) => ({ mid })),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (method === "PUT" && /\/renegotiate$/.test(url)) {
        return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ errorCode: "not_mocked" }), { status: 404 });
    });

    const hostToken = await getDevToken("host-d", "Host D");
    const { room, roomToken: hostRoomToken } = await createRoom(hostToken, "Delta Room", 6);
    await publishSampleStageMedia(room.room_id, hostRoomToken, "host");

    const viewerToken = await getDevToken("viewer-d", "Viewer D");
    const viewerJoin = await joinRoom(viewerToken, room.room_id);
    const sessRes = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/media/subscribe/session`,
      { method: "POST", headers: { Authorization: `Bearer ${viewerJoin.roomToken}` } },
    );
    const { sessionId: subSessionId } = (await sessRes.json()) as { sessionId: string };

    // 1. Initial subscribe adds host tracks (requiresImmediateRenegotiation: true)
    const sync1 = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/media/subscribe/tracks`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${viewerJoin.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sessionId: subSessionId }),
      },
    );
    expect(sync1.status).toBe(200);
    const body1 = (await sync1.json()) as SubscribeSyncResponse;
    expect(body1.delta).toEqual({ added: 2, removed: 0, updated: 0 });
    expect(body1.subscribedTracks.map((t) => t.trackName)).toEqual(["host-audio", "host-video"]);
    expect(subscribeCalls).toBe(1);

    // 2. While unchanged, re-sync returns sfu: null with ZERO SFU HTTP calls
    const syncNoop = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/media/subscribe/tracks`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${viewerJoin.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sessionId: subSessionId }),
      },
    );
    expect(syncNoop.status).toBe(200);
    const noopBody = (await syncNoop.json()) as SubscribeSyncResponse;
    expect(noopBody.sfu).toBeNull();
    expect(subscribeCalls).toBe(1);

    // 3. Approve & publish guest-1
    const g1Token = await getDevToken("guest-d1", "Guest D1");
    const g1Join = await joinRoom(g1Token, room.room_id);
    const g1Req = await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/requests`, {
      method: "POST",
      headers: { Authorization: `Bearer ${g1Join.roomToken}` },
    });
    const { request } = (await g1Req.json()) as { request: { id: string } };
    await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/requests/${request.id}/review`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hostRoomToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ approve: true }),
    });
    await publishSampleStageMedia(room.room_id, g1Join.roomToken, "g1");

    // 4. Attempting sync BEFORE finishing /renegotiate from step 1 returns 409 RENEGOTIATION_PENDING!
    const blockedSync = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/media/subscribe/tracks`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${viewerJoin.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sessionId: subSessionId }),
      },
    );
    expect(blockedSync.status).toBe(409);

    // 5. Complete /renegotiate, then sync adds ONLY guest-1 audio (policy keeps host video + active speaker)
    const reneg1 = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/media/sessions/${subSessionId}/renegotiate`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${viewerJoin.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ answerSdp: "v=0\r\nanswer\r\n" }),
      },
    );
    expect(reneg1.status).toBe(200);

    const sync2 = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/media/subscribe/tracks`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${viewerJoin.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sessionId: subSessionId }),
      },
    );
    expect(sync2.status).toBe(200);
    const body2 = (await sync2.json()) as SubscribeSyncResponse;
    expect(body2.delta).toEqual({ added: 1, removed: 0, updated: 0 });
    expect(body2.subscribedTracks.map((t) => t.trackName)).toEqual(["host-audio", "host-video", "g1-audio"]);

    // Complete second renegotiate and then remove guest-1; verify SFU tracks/close closes guest-1 mid!
    await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/media/sessions/${subSessionId}/renegotiate`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${viewerJoin.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ answerSdp: "v=0\r\nanswer2\r\n" }),
      },
    );
    await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/stage/remove`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hostRoomToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ targetUserId: "guest-d1" }),
    });

    const sync3 = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/media/subscribe/tracks`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${viewerJoin.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sessionId: subSessionId }),
      },
    );
    expect(sync3.status).toBe(200);
    const body3 = (await sync3.json()) as SubscribeSyncResponse;
    expect(body3.delta).toEqual({ added: 0, removed: 1, updated: 0 });
    expect(closeCalls).toBe(2); // 1 from stage/remove publisher close + 1 from subscriber closeTracks
    expect(lastClosedMids.length).toBe(1);
    expect(body3.subscribedTracks.map((t) => t.trackName)).toEqual(["host-audio", "host-video"]);
  });

  it("supports 1 host + 5 guests (6 publishers) + 20 viewers across 2 concurrent isolated rooms (Workers Runtime)", async () => {
    mockSfuFetch();

    // Room 1: 1 Host + 5 Guests + 20 Viewers
    const host1 = await getDevToken("r1-host", "R1 Host");
    const r1 = await createRoom(host1, "Full 6+20 Stage", 6);
    await publishSampleStageMedia(r1.room.room_id, r1.roomToken, "r1h");

    // Promote 5 guests simultaneously via invite/request flow and publish audio+video from each
    const guestTokens: string[] = [];
    for (let g = 1; g <= 5; g += 1) {
      const uid = `r1-guest-${g}`;
      const acc = await getDevToken(uid, `Guest ${g}`);
      const joined = await joinRoom(acc, r1.room.room_id);
      const reqRes = await SELF.fetch(`http://localhost/api/v1/rooms/${r1.room.room_id}/requests`, {
        method: "POST",
        headers: { Authorization: `Bearer ${joined.roomToken}` },
      });
      const { request } = (await reqRes.json()) as { request: { id: string } };
      const appRes = await SELF.fetch(
        `http://localhost/api/v1/rooms/${r1.room.room_id}/requests/${request.id}/review`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${r1.roomToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ approve: true }),
        },
      );
      expect(appRes.status).toBe(200);
      const pubRes = await publishSampleStageMedia(r1.room.room_id, joined.roomToken, `g${g}`);
      expect(pubRes.status).toBe(200);
      guestTokens.push(joined.roomToken);
    }

    // Room 2 running concurrently with its own host & viewer
    const host2 = await getDevToken("r2-host", "R2 Host");
    const r2 = await createRoom(host2, "Concurrent Room 2", 6);
    await publishSampleStageMedia(r2.room.room_id, r2.roomToken, "r2h");

    // Join 20 viewers concurrently in Room 1 and subscribe under HOST_PLUS_ACTIVE_SPEAKER policy
    const viewerSyncs = await Promise.all(
      Array.from({ length: 20 }, async (_, idx) => {
        const vAcc = await getDevToken(`r1-viewer-${idx + 1}`, `Viewer ${idx + 1}`);
        const vJoin = await joinRoom(vAcc, r1.room.room_id);
        expect(vJoin.role).toBe("VIEWER");

        const sRes = await SELF.fetch(
          `http://localhost/api/v1/rooms/${r1.room.room_id}/media/subscribe/session`,
          { method: "POST", headers: { Authorization: `Bearer ${vJoin.roomToken}` } },
        );
        const { sessionId } = (await sRes.json()) as { sessionId: string };
        const tRes = await SELF.fetch(
          `http://localhost/api/v1/rooms/${r1.room.room_id}/media/subscribe/tracks`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${vJoin.roomToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ sessionId }),
          },
        );
        return (await tRes.json()) as SubscribeSyncResponse;
      }),
    );

    // Every viewer should receive 1 host video + 6 stage audio tracks = 7 tracks (NOT all 6 video tracks)
    for (const sync of viewerSyncs) {
      const videoTracks = sync.subscribedTracks.filter((t) => t.kind === "video");
      const audioTracks = sync.subscribedTracks.filter((t) => t.kind === "audio");
      expect(videoTracks.length).toBe(1);
      expect(audioTracks.length).toBe(6);
      // Assert zero cross-room track bleed from Room 2
      expect(sync.subscribedTracks.some((t) => t.trackName.startsWith("r2h"))).toBe(false);
    }

    // Check Room 1 state snapshot: 6 ON_STAGE members, 12 active media publications, 20 audience viewers
    const snap1Res = await SELF.fetch(`http://localhost/api/v1/rooms/${r1.room.room_id}`, {
      headers: { Authorization: `Bearer ${host1}` },
    });
    const snap1Json = (await snap1Res.json()) as {
      room: { stage_members: Array<{ state: string }>; media_publications: unknown[]; viewer_count: number };
    };
    expect(snap1Json.room.stage_members.length).toBe(6);
    expect(snap1Json.room.stage_members.every((m) => m.state === "ON_STAGE")).toBe(true);
    expect(snap1Json.room.media_publications.length).toBe(12);
    expect(snap1Json.room.viewer_count).toBe(20);
  }, 15_000);
});
