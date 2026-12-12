import { env, SELF } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoom, getDevToken, joinRoom, mockSfuFetch, publishSampleStageMedia } from "./helpers.js";

describe("SFU negotiation contract, partial failures, viewer policies & KV circuit-breaker", () => {
  afterEach(async () => {
    await env.CONFIG_KV.delete("emergency:admission_disabled");
    vi.restoreAllMocks();
  });

  it("sends empty body on POST /sessions/new and enforces viewer subscription policies", async () => {
    let sessionSeq = 0;
    let sawEmptySessionBody = false;
    let subscribedTrackNames: string[] = [];

    mockSfuFetch((url, init) => {
      const method = (init?.method ?? "GET").toUpperCase();
      if (method === "POST" && /\/sessions\/new/.test(url)) {
        const headers = init?.headers as Record<string, string> | undefined;
        expect(headers?.["Authorization"]).toBe("Bearer test-sfu-secret-never-leak");
        sawEmptySessionBody = init?.body === undefined || init?.body === null;
        sessionSeq += 1;
        return new Response(JSON.stringify({ sessionId: `sfu-sess-${sessionSeq}` }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (method === "POST" && /\/tracks\/new/.test(url)) {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          tracks?: Array<{ location: string; trackName: string; mid?: string }>;
        };
        if (body.tracks?.[0]?.location === "remote") {
          subscribedTrackNames = body.tracks.map((t) => t.trackName);
        }
        return new Response(
          JSON.stringify({
            requiresImmediateRenegotiation: body.tracks?.[0]?.location === "remote",
            sessionDescription: { type: "offer", sdp: "v=0\r\n" },
            tracks: (body.tracks ?? []).map((t, idx) => ({
              location: t.location,
              trackName: t.trackName,
              mid: t.mid ?? String(idx),
            })),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 200 });
    });

    const hostToken = await getDevToken("host-pol", "Host");
    const { room, roomToken: hostRoomToken } = await createRoom(
      hostToken,
      "Policy Test",
      6,
      "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO",
    );
    await publishSampleStageMedia(room.room_id, hostRoomToken, "host");
    expect(sawEmptySessionBody).toBe(true);

    for (const gid of ["g1", "g2"]) {
      const gTok = await getDevToken(gid, gid);
      const gJoin = await joinRoom(gTok, room.room_id);
      const reqRes = await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/requests`, {
        method: "POST",
        headers: { Authorization: `Bearer ${gJoin.roomToken}` },
      });
      const { request } = (await reqRes.json()) as { request: { id: string } };
      await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/requests/${request.id}/review`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${hostRoomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ approve: true }),
      });
      await publishSampleStageMedia(room.room_id, gJoin.roomToken, gid);
    }

    const viewerTok = await getDevToken("viewer-pol", "Viewer");
    const viewerJoin = await joinRoom(viewerTok, room.room_id);
    const subSess = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/media/subscribe/session`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${viewerJoin.roomToken}` },
      },
    );
    const { sessionId: subSessionId } = (await subSess.json()) as { sessionId: string };

    const subTracks = await SELF.fetch(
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
    expect(subTracks.status).toBe(200);
    expect(subscribedTrackNames).toEqual(["host-audio", "host-video", "g1-audio", "g2-audio"]);
  });

  it("preserves healthy tracks on HTTP 200 partial batch failure and returns TURN ICE servers", async () => {
    mockSfuFetch((url) => {
      if (/\/sessions\/new/.test(url)) {
        return new Response(JSON.stringify({ sessionId: "sfu-partial-1" }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (/\/tracks\/new/.test(url)) {
        return new Response(
          JSON.stringify({
            requiresImmediateRenegotiation: false,
            sessionDescription: { type: "answer", sdp: "v=0\r\n" },
            tracks: [
              { location: "local", trackName: "host-audio", mid: "0" },
              {
                location: "local",
                trackName: "host-video",
                mid: "1",
                errorCode: "invalid_params",
                errorDescription: "Bad video transceiver",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (/\/credentials\/generate-ice-servers/.test(url)) {
        return new Response(
          JSON.stringify({
            iceServers: [
              { urls: ["turn:turn.cloudflare.com:3478?transport=udp"], username: "u", credential: "c" },
            ],
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    const hostToken = await getDevToken("host-part", "Host");
    const { room, roomToken } = await createRoom(hostToken, "Partial Test", 6);

    const iceRes = await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/media/ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${roomToken}` },
    });
    expect(iceRes.status).toBe(200);
    const iceJson = (await iceRes.json()) as { iceServers: Array<{ urls: string[] }> };
    expect(iceJson.iceServers[0]?.urls[0]).toContain("turn.cloudflare.com");

    const pub = await publishSampleStageMedia(room.room_id, roomToken, "host");
    expect(pub.status).toBe(200);
    const body = pub.data as { committedCount: number; failedTracks: Array<{ errorCode: string }> };
    expect(body.committedCount).toBe(1);
    expect(body.failedTracks.length).toBe(1);
  });

  it("enforces KV emergency admission kill-switch with HTTP 503", async () => {
    await env.CONFIG_KV.put("emergency:admission_disabled", "true");
    const hostToken = await getDevToken("host-kv", "Host");
    const res = await SELF.fetch("http://localhost/api/v1/rooms", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hostToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Blocked Room" }),
    });
    expect(res.status).toBe(503);
  });
});
