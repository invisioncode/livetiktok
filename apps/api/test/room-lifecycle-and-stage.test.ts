import { env, runDurableObjectAlarm, runInDurableObject, SELF } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRoom,
  getDevToken,
  joinRoom,
  mockSfuFetch,
  publishSampleStageMedia,
} from "./helpers.js";

describe("RoomDO lifecycle, concurrency & 1+5 stage capacity", () => {
  beforeEach(() => {
    mockSfuFetch();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps room INITIALIZING until host SFU media publishes, and isolates concurrent rooms", async () => {
    const hostA = await getDevToken("host-a", "Host A");
    const hostB = await getDevToken("host-b", "Host B");

    const roomA = await createRoom(hostA, "Room A", 6);
    const roomB = await createRoom(hostB, "Room B", 4);

    expect(roomA.status).toBe(201);
    expect(roomA.room.room_status).toBe("INITIALIZING");
    expect(roomB.room.room_status).toBe("INITIALIZING");

    const pubA = await publishSampleStageMedia(roomA.room.room_id, roomA.roomToken, "hostA");
    expect(pubA.status).toBe(200);

    const getA = await SELF.fetch(`http://localhost/api/v1/rooms/${roomA.room.room_id}`, {
      headers: { Authorization: `Bearer ${hostA}` },
    });
    const getB = await SELF.fetch(`http://localhost/api/v1/rooms/${roomB.room.room_id}`, {
      headers: { Authorization: `Bearer ${hostB}` },
    });

    const snapA = (await getA.json()) as { room: { room_status: string; stage_capacity: number } };
    const snapB = (await getB.json()) as { room: { room_status: string; stage_capacity: number } };

    expect(snapA.room.room_status).toBe("LIVE");
    expect(snapB.room.room_status).toBe("INITIALIZING");
    expect(snapB.room.stage_capacity).toBe(4);
  });

  it("enforces 1 host + 5 guests stage_capacity atomically under 10 concurrent approvals", async () => {
    const hostToken = await getDevToken("host-1", "Host");
    const { room, roomToken: hostRoomToken } = await createRoom(hostToken, "Stage Race", 6);
    await publishSampleStageMedia(room.room_id, hostRoomToken, "host");

    const viewers = await Promise.all(
      Array.from({ length: 10 }, async (_, idx) => {
        const uid = `viewer-${idx + 1}`;
        const tok = await getDevToken(uid, `Viewer ${idx + 1}`);
        const joined = await joinRoom(tok, room.room_id);
        const reqRes = await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/requests`, {
          method: "POST",
          headers: { Authorization: `Bearer ${joined.roomToken}` },
        });
        const reqJson = (await reqRes.json()) as { request: { id: string } };
        return { uid, reqId: reqJson.request.id, roomToken: joined.roomToken };
      }),
    );

    const approvals = await Promise.all(
      viewers.map((v) =>
        SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/requests/${v.reqId}/review`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${hostRoomToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ approve: true }),
        }),
      ),
    );

    const statuses = approvals.map((r) => r.status);
    expect(statuses.filter((s) => s === 200).length).toBe(5);
    expect(statuses.filter((s) => s === 409).length).toBe(5);

    const finalRes = await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}`, {
      headers: { Authorization: `Bearer ${hostToken}` },
    });
    const finalJson = (await finalRes.json()) as {
      room: { stage_members: Array<{ user_id: string }> };
    };
    expect(finalJson.room.stage_members.length).toBe(6);
  });

  it("supports host invite, guest accept/reject, remove guest, and leave/reconnect slot reuse", async () => {
    const hostToken = await getDevToken("host-2", "Host 2");
    const { room, roomToken: hostRoomToken } = await createRoom(hostToken, "Invite Flow", 6);
    await publishSampleStageMedia(room.room_id, hostRoomToken, "host");

    const g1Access = await getDevToken("guest-1", "Guest 1");
    const g1Join = await joinRoom(g1Access, room.room_id);

    const invRes = await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/invitations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hostRoomToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inviteeUserId: "guest-1", ttlSeconds: 60 }),
    });
    expect(invRes.status).toBe(201);
    const invData = (await invRes.json()) as { invitation: { id: string }; nonce: string };

    const accRes = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/invitations/${invData.invitation.id}/respond`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${g1Join.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ nonce: invData.nonce, accept: true }),
      },
    );
    expect(accRes.status).toBe(200);

    const g1Pub = await publishSampleStageMedia(room.room_id, g1Join.roomToken, "guest1");
    expect(g1Pub.status).toBe(200);

    const remRes = await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/stage/remove`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hostRoomToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ targetUserId: "guest-1", reason: "Rotating stage" }),
    });
    expect(remRes.status).toBe(200);
    const remData = (await remRes.json()) as { room: { stage_members: unknown[] } };
    expect(remData.room.stage_members.length).toBe(1);

    const req2 = await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/requests`, {
      method: "POST",
      headers: { Authorization: `Bearer ${g1Join.roomToken}` },
    });
    const req2Json = (await req2.json()) as { request: { id: string } };
    const app2 = await SELF.fetch(
      `http://localhost/api/v1/rooms/${room.room_id}/requests/${req2Json.request.id}/review`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${hostRoomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ approve: true }),
      },
    );
    expect(app2.status).toBe(200);

    const leaveRes = await SELF.fetch(`http://localhost/api/v1/rooms/${room.room_id}/stage/leave`, {
      method: "POST",
      headers: { Authorization: `Bearer ${g1Join.roomToken}` },
    });
    expect(leaveRes.status).toBe(200);
  });

  it("handles host disconnect grace window recovery and alarm expiration", async () => {
    const hostToken = await getDevToken("host-disc", "Host Disc");
    const { room, roomToken } = await createRoom(hostToken, "Disconnect Test", 6);
    await publishSampleStageMedia(room.room_id, roomToken, "host");

    const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(room.room_id));
    const discRes = await stub.handleParticipantDisconnect({ userId: "host-disc" });
    expect(discRes.ok).toBe(true);
    if (discRes.ok) {
      expect(discRes.data.room_status).toBe("HOST_RECONNECTING");
    }

    const rejoin = await joinRoom(hostToken, room.room_id);
    expect(rejoin.room.room_status).toBe("LIVE");

    await stub.handleParticipantDisconnect({ userId: "host-disc" });
    // Simulate grace deadline elapsed, then run DO alarm
    await runInDurableObject(stub, async (_instance, state) => {
      state.storage.sql.exec("UPDATE room_meta SET host_disconnect_deadline = ? WHERE id = 1", Date.now() - 1000);
    });
    const ran = await runDurableObjectAlarm(stub);
    expect(ran).toBe(true);

    const finalSnap = await stub.getSnapshot();
    expect(finalSnap.ok).toBe(true);
    if (finalSnap.ok) {
      expect(finalSnap.data.room_status).toBe("ENDED");
    }
  });
});
