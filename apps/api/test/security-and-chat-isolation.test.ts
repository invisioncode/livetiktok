import { SELF } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoom, getDevToken, joinRoom, mockSfuFetch, publishSampleStageMedia } from "./helpers.js";

describe("Security boundaries, IDOR, secret leak prevention & chat/media isolation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("blocks VIEWER from publishing media (403) with zero upstream SFU calls", async () => {
    let sfuCallCount = 0;
    const spy = mockSfuFetch();
    const hostToken = await getDevToken("host-sec", "Host");
    const { room, roomToken: hostRoomToken } = await createRoom(hostToken, "Sec Room", 6);
    await publishSampleStageMedia(room.room_id, hostRoomToken, "host");
    sfuCallCount = spy.mock.calls.length;

    const viewerAccess = await getDevToken("viewer-sec", "Viewer");
    const viewerJoin = await joinRoom(viewerAccess, room.room_id);

    const pubAttempt = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/media/publish/session`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${viewerJoin.roomToken}` },
      },
    );
    expect(pubAttempt.status).toBe(403);
    expect(spy.mock.calls.length).toBe(sfuCallCount);
  });

  it("blocks cross-room IDOR tokens", async () => {
    mockSfuFetch();
    const hostA = await getDevToken("host-a", "Host A");
    const hostB = await getDevToken("host-b", "Host B");
    const roomA = await createRoom(hostA, "Room A", 6);
    const roomB = await createRoom(hostB, "Room B", 6);

    const idorRes = await SELF.fetch(`http://localhost/api/v1/rooms/${roomB.room.room_id}/end`, {
      method: "POST",
      headers: { Authorization: `Bearer ${roomA.roomToken}` },
    });
    expect(idorRes.status).toBe(401);
  });

  it("rejects replayed invitation nonces and never leaks SFU secrets", async () => {
    mockSfuFetch();
    const hostToken = await getDevToken("host-inv", "Host");
    const { room, roomToken: hostRoomToken } = await createRoom(hostToken, "Nonce Room", 6);
    await publishSampleStageMedia(room.room_id, hostRoomToken, "host");

    const gAccess = await getDevToken("guest-replay", "Guest");
    const gJoin = await joinRoom(gAccess, room.room_id);

    const invRes = await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/invitations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hostRoomToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteeUserId: "guest-replay", ttlSeconds: 60 }),
    });
    const inv = (await invRes.json()) as { invitation: { id: string }; nonce: string };

    const firstAccept = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/invitations/${inv.invitation.id}/respond`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${gJoin.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ nonce: inv.nonce, accept: true }),
      },
    );
    expect(firstAccept.status).toBe(200);
    const bodyText = await firstAccept.text();
    expect(bodyText).not.toContain("test-sfu-secret-never-leak");
    expect(bodyText).not.toContain("test-turn-secret-never-leak");

    const replay = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/invitations/${inv.invitation.id}/respond`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${gJoin.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ nonce: inv.nonce, accept: true }),
      },
    );
    expect(replay.status).toBe(409);
  });

  it("rate-limits chat bursts (429) without disrupting active media publications", async () => {
    mockSfuFetch();
    const hostToken = await getDevToken("host-chat", "Host");
    const { room, roomToken: hostRoomToken } = await createRoom(hostToken, "Chat Isolation", 6);
    await publishSampleStageMedia(room.room_id, hostRoomToken, "host");

    const viewerAccess = await getDevToken("viewer-chat", "Viewer");
    const viewerJoin = await joinRoom(viewerAccess, room.room_id);

    const statuses: number[] = [];
    for (let i = 0; i < 7; i += 1) {
      const r = await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/chat`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${viewerJoin.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ body: `msg-${i}` }),
      });
      statuses.push(r.status);
    }

    expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(statuses[5]).toBe(429);
    expect(statuses[6]).toBe(429);

    const checkRoom = await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}`, {
      headers: { Authorization: `Bearer ${hostToken}` },
    });
    const checkJson = (await checkRoom.json()) as {
      room: { room_status: string; media_publications: unknown[] };
    };
    expect(checkJson.room.room_status).toBe("LIVE");
    expect(checkJson.room.media_publications.length).toBe(2);
  });
});
