import { env, SELF } from "cloudflare:test";
import { vi } from "vitest";
import schemaSql from "../migrations/0001_initial.sql?raw";

export async function applyTestMigrations(db: D1Database = env.DB): Promise<void> {
  const cleaned = schemaSql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  const statements = cleaned
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  await db.batch(statements.map((stmt) => db.prepare(stmt)));
}

export async function getDevToken(
  userId: string,
  displayName = userId,
  systemRole: "USER" | "ADMIN" = "USER",
): Promise<string> {
  const res = await SELF.fetch("http://localhost/api/v1/dev/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, displayName, systemRole }),
  });
  const data = (await res.json()) as { accessToken: string };
  return data.accessToken;
}

export async function createRoom(
  hostToken: string,
  title = "Test Room",
  stageCapacity = 6,
  audienceSubscriptionPolicy:
    | "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO"
    | "ALL_STAGE_VIDEO"
    | "AUDIO_ONLY" = "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO",
) {
  const res = await SELF.fetch("http://localhost/api/v1/rooms", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${hostToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title, stageCapacity, audienceSubscriptionPolicy }),
  });
  const data = (await res.json()) as {
    room: import("@tiktok-live/shared-types").RoomStateSnapshot;
    roomToken: string;
  };
  return { status: res.status, ...data };
}

export async function joinRoom(userToken: string, roomId: string) {
  const res = await SELF.fetch(`http://localhost/api/v1/rooms/${roomId}/join`, {
    method: "POST",
    headers: { Authorization: `Bearer ${userToken}` },
  });
  const data = (await res.json()) as {
    room: import("@tiktok-live/shared-types").RoomStateSnapshot;
    role: import("@tiktok-live/shared-types").RoomRole;
    roomToken: string;
  };
  return { status: res.status, ...data };
}

export type SfuMockHandler = (
  url: string,
  init: RequestInit | undefined,
) => Response | Promise<Response>;

export function mockSfuFetch(customHandler?: SfuMockHandler) {
  const originalFetch = globalThis.fetch.bind(globalThis);
  let seq = 0;

  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    if (!url.startsWith("https://rtc.live.cloudflare.com")) {
      return originalFetch(input, init);
    }

    if (customHandler) {
      return customHandler(url, init);
    }

    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "POST" && /\/v1\/apps\/[^/]+\/sessions\/new/.test(url)) {
      seq += 1;
      return new Response(JSON.stringify({ sessionId: `sfu-sess-${seq}` }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (method === "POST" && /\/v1\/apps\/[^/]+\/sessions\/[^/]+\/tracks\/new/.test(url)) {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        tracks?: Array<{ location: string; trackName: string; mid?: string; sessionId?: string }>;
      };
      const tracks = (body.tracks ?? []).map((t, idx) => ({
        location: t.location,
        trackName: t.trackName,
        mid: t.mid ?? String(idx),
        ...(t.sessionId ? { sessionId: t.sessionId } : {}),
      }));
      return new Response(
        JSON.stringify({
          requiresImmediateRenegotiation: body.tracks?.[0]?.location === "remote",
          sessionDescription: {
            type: body.tracks?.[0]?.location === "remote" ? "offer" : "answer",
            sdp: "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n",
          },
          tracks,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (method === "PUT" && /\/tracks\/close$/.test(url)) {
      return new Response(
        JSON.stringify({ requiresImmediateRenegotiation: false, tracks: [] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (method === "PUT" && /\/renegotiate$/.test(url)) {
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (method === "POST" && /\/credentials\/generate-ice-servers$/.test(url)) {
      return new Response(
        JSON.stringify({
          iceServers: [
            { urls: ["turn:turn.cloudflare.com:3478?transport=udp"], username: "u", credential: "c" },
          ],
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response(JSON.stringify({ errorCode: "unexpected_mock_route" }), { status: 404 });
  });
}

export async function publishSampleStageMedia(roomId: string, roomToken: string, prefix: string) {
  const sessRes = await SELF.fetch(
    `http://localhost/api/v1/rooms/${roomId}/media/publish/session`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${roomToken}` },
    },
  );
  if (sessRes.status !== 201) {
    return { status: sessRes.status, data: await sessRes.json() };
  }
  const { sessionId } = (await sessRes.json()) as { sessionId: string };
  const pubRes = await SELF.fetch(
    `http://localhost/api/v1/rooms/${roomId}/media/publish/tracks`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${roomToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sessionId,
        offerSdp: "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n",
        tracks: [
          { trackName: `${prefix}-audio`, mid: "0", kind: "audio", rids: [] },
          { trackName: `${prefix}-video`, mid: "1", kind: "video", rids: ["f", "h"] },
        ],
      }),
    },
  );
  return { status: pubRes.status, sessionId, data: await pubRes.json() };
}
