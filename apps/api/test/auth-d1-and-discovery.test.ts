import { env, SELF } from "cloudflare:test";
import type { LiveRoomListing, PublicUserProfile, UserNotificationItem } from "@tiktok-live/shared-types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyTestMigrations, createRoom, joinRoom, mockSfuFetch, publishSampleStageMedia } from "./helpers.js";

describe("Phase 2 Auth (D1 + PBKDF2), R2 uploads, Discovery feed, Moderation & Notifications", () => {
  beforeEach(async () => {
    await applyTestMigrations(env.DB);
    await env.CONFIG_KV.delete("discovery:live:v1");
    mockSfuFetch();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("registers, logs in, refreshes (rotating token), updates profile, and uploads/fetches R2 media", async () => {
    const reg = await SELF.fetch("http://localhost/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "creator_one",
        email: "creator1@example.com",
        password: "StrongPassword123!",
        displayName: "Creator One",
      }),
    });
    expect(reg.status).toBe(201);
    const regJson = (await reg.json()) as {
      accessToken: string;
      refreshToken: string;
      user: PublicUserProfile;
    };
    expect(regJson.user.username).toBe("creator_one");
    expect(regJson.user.system_role).toBe("USER");

    // Duplicate email rejected with 409
    const dup = await SELF.fetch("http://localhost/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "creator_one_dup",
        email: "creator1@example.com",
        password: "StrongPassword123!",
        displayName: "Dup",
      }),
    });
    expect(dup.status).toBe(409);

    // Wrong password rejected 401
    const badLogin = await SELF.fetch("http://localhost/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "creator_one", password: "wrong" }),
    });
    expect(badLogin.status).toBe(401);

    // Real login succeeds
    const goodLogin = await SELF.fetch("http://localhost/api/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "creator1@example.com", password: "StrongPassword123!" }),
    });
    expect(goodLogin.status).toBe(200);
    const loginJson = (await goodLogin.json()) as { accessToken: string; refreshToken: string };

    // Refresh token rotates and rejects reuse of old refresh token
    const refRes = await SELF.fetch("http://localhost/api/v1/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: loginJson.refreshToken }),
    });
    expect(refRes.status).toBe(200);
    const replayRef = await SELF.fetch("http://localhost/api/v1/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: loginJson.refreshToken }),
    });
    expect(replayRef.status).toBe(401);

    // Upload image to R2 (reject bad MIME 415, accept PNG 201, serve back)
    const badMime = await SELF.fetch("http://localhost/api/v1/media/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${regJson.accessToken}`,
        "Content-Type": "application/javascript",
      },
      body: "console.log('xss')",
    });
    expect(badMime.status).toBe(415);

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const upRes = await SELF.fetch("http://localhost/api/v1/media/upload?kind=avatar", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${regJson.accessToken}`,
        "Content-Type": "image/png",
      },
      body: pngBytes,
    });
    expect(upRes.status).toBe(201);
    const upJson = (await upRes.json()) as { url: string };
    const getImg = await SELF.fetch(`http://localhost${upJson.url}`);
    expect(getImg.status).toBe(200);
    expect(getImg.headers.get("Content-Type")).toBe("image/png");

    // Profile update persists in D1
    const profRes = await SELF.fetch("http://localhost/api/v1/users/me/profile", {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${regJson.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ displayName: "Updated Creator", bio: "Live daily", avatarUrl: upJson.url }),
    });
    expect(profRes.status).toBe(200);
    const profJson = (await profRes.json()) as { user: PublicUserProfile };
    expect(profJson.user.display_name).toBe("Updated Creator");
    expect(profJson.user.avatar_url).toBe(upJson.url);
  });

  it("populates discovery feed only with LIVE rooms (no fake rooms), supports filtering, invitations -> notifications, and user blocking", async () => {
    const hReg = await SELF.fetch("http://localhost/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "dj_host",
        email: "dj@example.com",
        password: "Password1234!",
        displayName: "DJ Host",
      }),
    });
    const hAuth = (await hReg.json()) as { accessToken: string; user: PublicUserProfile };

    const vReg = await SELF.fetch("http://localhost/api/v1/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "fan_one",
        email: "fan1@example.com",
        password: "Password1234!",
        displayName: "Fan One",
      }),
    });
    const vAuth = (await vReg.json()) as { accessToken: string; user: PublicUserProfile };

    // Before going LIVE, discovery returns 0 rooms
    const emptyFeed = await SELF.fetch("http://localhost/api/v1/rooms");
    const emptyJson = (await emptyFeed.json()) as { rooms: LiveRoomListing[] };
    expect(emptyJson.rooms).toEqual([]);

    // Create room (INITIALIZING — still omitted from discovery until LIVE)
    const createRes = await SELF.fetch("http://localhost/api/v1/rooms", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hAuth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "Acoustic Set", category: "music", stageCapacity: 6 }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      room: { room_id: string };
      roomToken: string;
    };

    const initFeed = await SELF.fetch("http://localhost/api/v1/rooms");
    expect(((await initFeed.json()) as { rooms: LiveRoomListing[] }).rooms.length).toBe(0);

    // Publish host media -> transitions to LIVE in DO + D1
    await publishSampleStageMedia(created.room.room_id, created.roomToken, "dj");
    const liveFeed = await SELF.fetch("http://localhost/api/v1/rooms?category=music&q=acoustic");
    const liveJson = (await liveFeed.json()) as { rooms: LiveRoomListing[] };
    expect(liveJson.rooms.length).toBe(1);
    expect(liveJson.rooms[0]!.title).toBe("Acoustic Set");
    expect(liveJson.rooms[0]!.host_username).toBe("dj_host");

    // Viewer joins, host invites viewer -> creates persisted D1 notification
    await joinRoom(vAuth.accessToken, created.room.room_id);
    const invRes = await SELF.fetch(
      `http://localhost/api/v1/rooms/${created.room.room_id}/invitations`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${created.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ inviteeUserId: vAuth.user.user_id, ttlSeconds: 60 }),
      },
    );
    expect(invRes.status).toBe(201);

    const notifsRes = await SELF.fetch("http://localhost/api/v1/notifications", {
      headers: { Authorization: `Bearer ${vAuth.accessToken}` },
    });
    const notifsJson = (await notifsRes.json()) as { notifications: UserNotificationItem[] };
    expect(notifsJson.notifications.length).toBe(1);
    expect(notifsJson.notifications[0]!.kind).toBe("STAGE_INVITATION");

    // Block abusive user -> kicks/blocks in RoomDO and prevents re-joining (403)
    const blkRes = await SELF.fetch(
      `http://localhost/api/v1/rooms/${created.room.room_id}/blocks`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${created.roomToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ targetUserId: vAuth.user.user_id, reason: "Spam" }),
      },
    );
    expect(blkRes.status).toBe(200);

    const rejoinBlocked = await SELF.fetch(
      `http://localhost/api/v1/rooms/${created.room.room_id}/join`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${vAuth.accessToken}` },
      },
    );
    expect(rejoinBlocked.status).toBe(403);

    // End room -> removed from discovery feed
    await SELF.fetch(`http://localhost/api/v1/rooms/${created.room.room_id}/end`, {
      method: "POST",
      headers: { Authorization: `Bearer ${created.roomToken}` },
    });
    await env.CONFIG_KV.delete("discovery:live:v1");
    const afterEndFeed = await SELF.fetch("http://localhost/api/v1/rooms");
    expect(((await afterEndFeed.json()) as { rooms: LiveRoomListing[] }).rooms.length).toBe(0);
  });
});
