import type { RoomDO } from "./do/room-do.js";

export interface AppEnv {
  ROOM_DO: DurableObjectNamespace<RoomDO>;
  DB: D1Database;
  MEDIA_BUCKET: R2Bucket;
  CONFIG_KV: KVNamespace;
  ENVIRONMENT: string;
  DEFAULT_STAGE_CAPACITY: string;
  HOST_RECONNECT_GRACE_SECONDS: string;
  CORS_ALLOWED_ORIGINS: string;
  SFU_APP_ID: string;
  SFU_APP_SECRET: string;
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
  JWT_SECRET: string;
  ROOM_TOKEN_SECRET: string;
  ADMIN_BOOTSTRAP_SECRET?: string;
  REQUIRE_CF_ACCESS?: string;
}
