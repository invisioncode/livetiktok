import type { RoomRole, RoomTokenClaims, UserTokenClaims } from "@tiktok-live/shared-types";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function generateOpaqueNonce(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export async function signJwt<T extends object>(payload: T, secret: string): Promise<string> {
  const header = toBase64Url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signingInput = `${header}.${body}`;
  const key = await importHmacKey(secret);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(signingInput));
  return `${signingInput}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function verifyJwt<T extends { exp?: number }>(token: string, secret: string): Promise<T | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, bodyPart, sigPart] = parts;
  if (!headerPart || !bodyPart || !sigPart) return null;

  let sigBytes: Uint8Array<ArrayBuffer>;
  try {
    sigBytes = fromBase64Url(sigPart);
  } catch {
    return null;
  }

  const key = await importHmacKey(secret);
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes,
    encoder.encode(`${headerPart}.${bodyPart}`),
  );
  if (!valid) return null;

  try {
    const parsed = JSON.parse(decoder.decode(fromBase64Url(bodyPart))) as T;
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof parsed.exp === "number" && parsed.exp <= nowSec) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function signUserAccessToken(
  input: { userId: string; displayName: string; systemRole?: "USER" | "ADMIN"; ttlSeconds?: number },
  secret: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const claims: UserTokenClaims = {
    sub: input.userId,
    displayName: input.displayName,
    systemRole: input.systemRole ?? "USER",
    typ: "access",
    iat: now,
    exp: now + (input.ttlSeconds ?? 900),
  };
  return signJwt(claims, secret);
}

export async function signRoomAccessToken(
  input: {
    userId: string;
    displayName: string;
    roomId: string;
    role: RoomRole;
    roomRevision: number;
    ttlSeconds?: number;
  },
  secret: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const claims: RoomTokenClaims = {
    sub: input.userId,
    displayName: input.displayName,
    roomId: input.roomId,
    role: input.role,
    roomRevision: input.roomRevision,
    typ: "room",
    iat: now,
    exp: now + (input.ttlSeconds ?? 300),
  };
  return signJwt(claims, secret);
}
