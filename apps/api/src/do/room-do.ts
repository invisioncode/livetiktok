import { DurableObject } from "cloudflare:workers";
import {
  computeSubscriptionDelta,
  resolveAuthorizedTracks,
  type AuthorizedRemoteTrack,
  type ExistingRemoteSubscription,
} from "@tiktok-live/media-protocol";
import type {
  AudiencePresence,
  AudienceSubscriptionPolicy,
  ChatMessage,
  GuestInvitation,
  GuestJoinRequest,
  MediaPublication,
  ModeratorPermission,
  RoomParticipant,
  RoomRole,
  RoomStateSnapshot,
  RoomStatus,
  StageMember,
  SubscribedTrackMapping,
  WsServerEvent,
} from "@tiktok-live/shared-types";
import { WsClientMessageSchema } from "@tiktok-live/shared-types";
import { generateOpaqueNonce, sha256Hex } from "../auth/tokens.js";
import type { AppEnv } from "../env.js";

export type RoomResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string };

interface SocketAttachment {
  userId: string;
  displayName: string;
  role: RoomRole;
}

interface RoomMetaRow extends Record<string, SqlStorageValue> {
  room_id: string;
  host_user_id: string;
  title: string;
  room_status: string;
  stage_capacity: number;
  audience_subscription_policy: string;
  active_speaker_user_id: string | null;
  room_revision: number;
  host_disconnect_deadline: number | null;
  created_at: number;
  ended_at: number | null;
}

interface StageMemberRow extends Record<string, SqlStorageValue> {
  user_id: string;
  display_name: string;
  role: string;
  state: string;
  slot_index: number;
  pub_session_id: string | null;
  audio_muted: number;
  video_muted: number;
  host_muted_audio: number;
  host_muted_video: number;
  connected: number;
  seat_epoch: number;
  promoting_expires_at: number | null;
  disconnect_expires_at: number | null;
  updated_at: number;
}

const PROMOTING_LEASE_MS = 30_000;
const GUEST_DISCONNECT_GRACE_MS = 30_000;
const CHAT_WINDOW_MS = 5_000;
const CHAT_MAX_PER_WINDOW = 5;

function ok<T>(data: T): RoomResult<T> {
  return { ok: true, data };
}

function fail<T = never>(status: number, code: string, message: string): RoomResult<T> {
  return { ok: false, status, code, message };
}

export class RoomDO extends DurableObject<AppEnv> {
  constructor(ctx: DurableObjectState, env: AppEnv) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_meta (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          room_id TEXT NOT NULL,
          host_user_id TEXT NOT NULL,
          title TEXT NOT NULL,
          room_status TEXT NOT NULL,
          stage_capacity INTEGER NOT NULL,
          audience_subscription_policy TEXT NOT NULL,
          active_speaker_user_id TEXT,
          room_revision INTEGER NOT NULL DEFAULT 1,
          host_disconnect_deadline INTEGER,
          created_at INTEGER NOT NULL,
          ended_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS participants (
          user_id TEXT PRIMARY KEY,
          display_name TEXT NOT NULL,
          role TEXT NOT NULL,
          connected INTEGER NOT NULL DEFAULT 0,
          joined_at INTEGER NOT NULL,
          last_seen_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS stage_members (
          user_id TEXT PRIMARY KEY,
          display_name TEXT NOT NULL,
          role TEXT NOT NULL,
          state TEXT NOT NULL,
          slot_index INTEGER NOT NULL UNIQUE,
          pub_session_id TEXT,
          audio_muted INTEGER NOT NULL DEFAULT 0,
          video_muted INTEGER NOT NULL DEFAULT 0,
          host_muted_audio INTEGER NOT NULL DEFAULT 0,
          host_muted_video INTEGER NOT NULL DEFAULT 0,
          connected INTEGER NOT NULL DEFAULT 1,
          seat_epoch INTEGER NOT NULL DEFAULT 1,
          promoting_expires_at INTEGER,
          disconnect_expires_at INTEGER,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS guest_join_requests (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          display_name TEXT NOT NULL,
          status TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          reviewed_at INTEGER,
          reviewed_by TEXT
        );
        CREATE TABLE IF NOT EXISTS guest_invitations (
          id TEXT PRIMARY KEY,
          inviter_user_id TEXT NOT NULL,
          invitee_user_id TEXT NOT NULL,
          nonce_hash TEXT NOT NULL UNIQUE,
          status TEXT NOT NULL,
          expires_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          responded_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS media_publications (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          pub_session_id TEXT NOT NULL,
          track_name TEXT NOT NULL,
          kind TEXT NOT NULL,
          mid TEXT NOT NULL,
          status TEXT NOT NULL,
          rids_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS session_ownership (
          session_id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          session_kind TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'active',
          in_flight_until INTEGER,
          pending_renegotiation INTEGER NOT NULL DEFAULT 0,
          lock_epoch INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS session_subscriptions (
          session_id TEXT NOT NULL,
          publisher_user_id TEXT NOT NULL,
          publisher_session_id TEXT NOT NULL,
          track_name TEXT NOT NULL,
          mid TEXT NOT NULL,
          kind TEXT NOT NULL,
          preferred_rid TEXT,
          status TEXT NOT NULL DEFAULT 'active',
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (session_id, publisher_session_id, track_name)
        );
        CREATE TABLE IF NOT EXISTS moderator_permissions (
          user_id TEXT PRIMARY KEY,
          can_delete_chat INTEGER NOT NULL DEFAULT 1,
          can_mute_guest INTEGER NOT NULL DEFAULT 1,
          can_kick_viewer INTEGER NOT NULL DEFAULT 1,
          granted_by TEXT NOT NULL,
          granted_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS blocked_users (
          user_id TEXT PRIMARY KEY,
          blocked_by TEXT NOT NULL,
          reason TEXT,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS chat_messages (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          display_name TEXT NOT NULL,
          role TEXT NOT NULL,
          body TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'VISIBLE',
          deleted_by TEXT,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS chat_rate_limits (
          user_id TEXT PRIMARY KEY,
          window_start INTEGER NOT NULL,
          count INTEGER NOT NULL
        );
      `);
      // Safe additive column migration for pre-existing local DO SQLite files
      const cols = new Set(
        this.ctx.storage.sql
          .exec<{ name: string }>("PRAGMA table_info(session_ownership)")
          .toArray()
          .map((c) => c.name),
      );
      if (!cols.has("status")) {
        this.ctx.storage.sql.exec("ALTER TABLE session_ownership ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
      }
      if (!cols.has("in_flight_until")) {
        this.ctx.storage.sql.exec("ALTER TABLE session_ownership ADD COLUMN in_flight_until INTEGER");
      }
      if (!cols.has("pending_renegotiation")) {
        this.ctx.storage.sql.exec("ALTER TABLE session_ownership ADD COLUMN pending_renegotiation INTEGER NOT NULL DEFAULT 0");
      }
      if (!cols.has("lock_epoch")) {
        this.ctx.storage.sql.exec("ALTER TABLE session_ownership ADD COLUMN lock_epoch INTEGER NOT NULL DEFAULT 0");
      }
    });
  }

  private getMeta(): RoomMetaRow | null {
    const rows = this.ctx.storage.sql
      .exec<RoomMetaRow>("SELECT * FROM room_meta WHERE id = 1")
      .toArray();
    return rows[0] ?? null;
  }

  private bumpRevision(now: number): number {
    const row = this.ctx.storage.sql
      .exec<{ room_revision: number }>(
        "UPDATE room_meta SET room_revision = room_revision + 1 WHERE id = 1 RETURNING room_revision",
      )
      .one();
    void now;
    return row.room_revision;
  }

  private getEffectiveRole(userId: string, meta: RoomMetaRow): RoomRole {
    if (userId === meta.host_user_id) return "HOST";
    const stage = this.ctx.storage.sql
      .exec<{ role: string }>("SELECT role FROM stage_members WHERE user_id = ? AND state != 'DEMOTING'", userId)
      .toArray()[0];
    if (stage) {
      return stage.role as RoomRole;
    }
    const mod = this.ctx.storage.sql
      .exec<{ user_id: string }>("SELECT user_id FROM moderator_permissions WHERE user_id = ?", userId)
      .toArray()[0];
    if (mod) return "MODERATOR";
    return "VIEWER";
  }

  private isBlocked(userId: string): boolean {
    const row = this.ctx.storage.sql
      .exec<{ user_id: string }>("SELECT user_id FROM blocked_users WHERE user_id = ?", userId)
      .toArray()[0];
    return Boolean(row);
  }

  private nextAvailableSlot(capacity: number): number | null {
    const used = new Set(
      this.ctx.storage.sql
        .exec<{ slot_index: number }>("SELECT slot_index FROM stage_members")
        .toArray()
        .map((r) => r.slot_index),
    );
    for (let slot = 0; slot < capacity; slot += 1) {
      if (!used.has(slot)) return slot;
    }
    return null;
  }

  private buildSnapshot(): RoomStateSnapshot {
    const meta = this.getMeta();
    if (!meta) {
      throw new Error("Room not initialized");
    }

    const participants = this.ctx.storage.sql
      .exec<{
        user_id: string;
        display_name: string;
        role: string;
        connected: number;
        joined_at: number;
      }>("SELECT user_id, display_name, role, connected, joined_at FROM participants ORDER BY joined_at ASC")
      .toArray()
      .map(
        (r): RoomParticipant => ({
          user_id: r.user_id,
          display_name: r.display_name,
          role: r.role as RoomRole,
          connected: r.connected === 1,
          joined_at: r.joined_at,
        }),
      );

    const stageMembers = this.ctx.storage.sql
      .exec<StageMemberRow>("SELECT * FROM stage_members ORDER BY slot_index ASC")
      .toArray()
      .map(
        (r): StageMember => ({
          user_id: r.user_id,
          display_name: r.display_name,
          role: r.role as StageMember["role"],
          state: r.state as StageMember["state"],
          slot_index: r.slot_index,
          pub_session_id: r.pub_session_id,
          audio_muted: r.audio_muted === 1,
          video_muted: r.video_muted === 1,
          host_muted_audio: r.host_muted_audio === 1,
          host_muted_video: r.host_muted_video === 1,
          connected: r.connected === 1,
          seat_epoch: r.seat_epoch,
          updated_at: r.updated_at,
        }),
      );

    const requests = this.ctx.storage.sql
      .exec<{
        id: string;
        user_id: string;
        display_name: string;
        status: string;
        created_at: number;
        reviewed_at: number | null;
        reviewed_by: string | null;
      }>("SELECT * FROM guest_join_requests WHERE status = 'PENDING' ORDER BY created_at ASC")
      .toArray()
      .map(
        (r): GuestJoinRequest => ({
          id: r.id,
          room_id: meta.room_id,
          user_id: r.user_id,
          display_name: r.display_name,
          status: r.status as GuestJoinRequest["status"],
          created_at: r.created_at,
          reviewed_at: r.reviewed_at,
          reviewed_by: r.reviewed_by,
        }),
      );

    const invitations = this.ctx.storage.sql
      .exec<{
        id: string;
        inviter_user_id: string;
        invitee_user_id: string;
        status: string;
        expires_at: number;
        created_at: number;
        responded_at: number | null;
      }>("SELECT id, inviter_user_id, invitee_user_id, status, expires_at, created_at, responded_at FROM guest_invitations WHERE status = 'PENDING' ORDER BY created_at DESC")
      .toArray()
      .map(
        (r): GuestInvitation => ({
          id: r.id,
          room_id: meta.room_id,
          inviter_user_id: r.inviter_user_id,
          invitee_user_id: r.invitee_user_id,
          status: r.status as GuestInvitation["status"],
          expires_at: r.expires_at,
          created_at: r.created_at,
          responded_at: r.responded_at,
        }),
      );

    const publications = this.ctx.storage.sql
      .exec<{
        id: string;
        user_id: string;
        pub_session_id: string;
        track_name: string;
        kind: string;
        mid: string;
        status: string;
        rids_json: string;
        updated_at: number;
      }>("SELECT * FROM media_publications WHERE status = 'active' ORDER BY updated_at ASC")
      .toArray()
      .map(
        (r): MediaPublication => ({
          id: r.id,
          user_id: r.user_id,
          pub_session_id: r.pub_session_id,
          track_name: r.track_name,
          kind: r.kind as MediaPublication["kind"],
          mid: r.mid,
          status: r.status as MediaPublication["status"],
          rids: JSON.parse(r.rids_json) as string[],
          updated_at: r.updated_at,
        }),
      );

    const audiencePresence = this.ctx.storage.sql
      .exec<{
        user_id: string;
        display_name: string;
        connected: number;
        last_seen_at: number;
      }>("SELECT user_id, display_name, connected, last_seen_at FROM participants WHERE role = 'VIEWER' AND connected = 1")
      .toArray()
      .map(
        (r): AudiencePresence => ({
          user_id: r.user_id,
          display_name: r.display_name,
          connected: r.connected === 1,
          last_seen_at: r.last_seen_at,
        }),
      );

    const moderators = this.ctx.storage.sql
      .exec<{
        user_id: string;
        can_delete_chat: number;
        can_mute_guest: number;
        can_kick_viewer: number;
        granted_by: string;
        granted_at: number;
      }>("SELECT * FROM moderator_permissions")
      .toArray()
      .map(
        (r): ModeratorPermission => ({
          user_id: r.user_id,
          can_delete_chat: r.can_delete_chat === 1,
          can_mute_guest: r.can_mute_guest === 1,
          can_kick_viewer: r.can_kick_viewer === 1,
          granted_by: r.granted_by,
          granted_at: r.granted_at,
        }),
      );

    return {
      room_id: meta.room_id,
      host_user_id: meta.host_user_id,
      title: meta.title,
      room_status: meta.room_status as RoomStatus,
      participants,
      stage_members: stageMembers,
      stage_capacity: meta.stage_capacity,
      pending_guest_requests: requests,
      invitations,
      media_publications: publications,
      audience_presence: audiencePresence,
      moderator_permissions: moderators,
      audience_subscription_policy: meta.audience_subscription_policy as AudienceSubscriptionPolicy,
      active_speaker_user_id: meta.active_speaker_user_id,
      viewer_count: audiencePresence.length,
      room_revision: meta.room_revision,
      created_at: meta.created_at,
      ended_at: meta.ended_at,
    };
  }

  private getRecentChat(limit = 50): ChatMessage[] {
    return this.ctx.storage.sql
      .exec<{
        id: string;
        user_id: string;
        display_name: string;
        role: string;
        body: string;
        status: string;
        deleted_by: string | null;
        created_at: number;
      }>("SELECT * FROM chat_messages ORDER BY created_at DESC LIMIT ?", limit)
      .toArray()
      .reverse()
      .map((r) => ({
        id: r.id,
        room_id: this.getMeta()?.room_id ?? "",
        user_id: r.user_id,
        display_name: r.display_name,
        role: r.role as RoomRole,
        body: r.status === "DELETED" ? "" : r.body,
        status: r.status as ChatMessage["status"],
        deleted_by: r.deleted_by,
        created_at: r.created_at,
      }));
  }

  private broadcast(event: WsServerEvent, targetUserId?: string): void {
    const serialized = JSON.stringify(event);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        if (targetUserId) {
          const att = ws.deserializeAttachment() as SocketAttachment | null;
          if (!att || att.userId !== targetUserId) continue;
        }
        ws.send(serialized);
      } catch {
        // Ignore closed/broken socket during broadcast
      }
    }
  }

  private async scheduleNextAlarm(): Promise<void> {
    const meta = this.getMeta();
    if (!meta || meta.room_status === "ENDED") return;

    const deadlines: number[] = [];
    if (meta.host_disconnect_deadline !== null) {
      deadlines.push(meta.host_disconnect_deadline);
    }

    const promo = this.ctx.storage.sql
      .exec<{ d: number | null }>("SELECT MIN(promoting_expires_at) AS d FROM stage_members WHERE promoting_expires_at IS NOT NULL")
      .toArray()[0]?.d;
    if (typeof promo === "number") deadlines.push(promo);

    const disc = this.ctx.storage.sql
      .exec<{ d: number | null }>("SELECT MIN(disconnect_expires_at) AS d FROM stage_members WHERE disconnect_expires_at IS NOT NULL")
      .toArray()[0]?.d;
    if (typeof disc === "number") deadlines.push(disc);

    const inv = this.ctx.storage.sql
      .exec<{ d: number | null }>("SELECT MIN(expires_at) AS d FROM guest_invitations WHERE status = 'PENDING'")
      .toArray()[0]?.d;
    if (typeof inv === "number") deadlines.push(inv);

    if (deadlines.length > 0) {
      await this.ctx.storage.setAlarm(Math.min(...deadlines));
    }
  }

  async initializeRoom(input: {
    roomId: string;
    hostUserId: string;
    hostDisplayName: string;
    title: string;
    stageCapacity: number;
    audienceSubscriptionPolicy: AudienceSubscriptionPolicy;
  }): Promise<RoomResult<RoomStateSnapshot>> {
    const existing = this.getMeta();
    if (existing) {
      return fail(409, "ROOM_ALREADY_EXISTS", "Room already initialized");
    }

    const now = Date.now();
    this.ctx.storage.sql.exec(
      `INSERT INTO room_meta (
        id, room_id, host_user_id, title, room_status, stage_capacity,
        audience_subscription_policy, active_speaker_user_id, room_revision, created_at
      ) VALUES (1, ?, ?, ?, 'INITIALIZING', ?, ?, ?, 1, ?)`,
      input.roomId,
      input.hostUserId,
      input.title,
      input.stageCapacity,
      input.audienceSubscriptionPolicy,
      input.hostUserId,
      now,
    );

    this.ctx.storage.sql.exec(
      `INSERT INTO participants (user_id, display_name, role, connected, joined_at, last_seen_at)
       VALUES (?, ?, 'HOST', 0, ?, ?)`,
      input.hostUserId,
      input.hostDisplayName,
      now,
      now,
    );

    this.ctx.storage.sql.exec(
      `INSERT INTO stage_members (
        user_id, display_name, role, state, slot_index, connected, seat_epoch, promoting_expires_at, updated_at
      ) VALUES (?, ?, 'HOST', 'PROMOTING', 0, 1, 1, ?, ?)`,
      input.hostUserId,
      input.hostDisplayName,
      now + PROMOTING_LEASE_MS,
      now,
    );

    await this.scheduleNextAlarm();
    return ok(this.buildSnapshot());
  }

  async getSnapshot(): Promise<RoomResult<RoomStateSnapshot>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    return ok(this.buildSnapshot());
  }

  async joinParticipant(input: {
    userId: string;
    displayName: string;
  }): Promise<RoomResult<{ snapshot: RoomStateSnapshot; role: RoomRole }>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status === "ENDED") return fail(410, "ROOM_ENDED", "Room has ended");
    if (this.isBlocked(input.userId)) return fail(403, "USER_BLOCKED", "You are blocked from this room");

    const now = Date.now();
    const role = this.getEffectiveRole(input.userId, meta);
    this.ctx.storage.sql.exec(
      `INSERT INTO participants (user_id, display_name, role, connected, joined_at, last_seen_at)
       VALUES (?, ?, ?, 1, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         display_name = excluded.display_name,
         role = excluded.role,
         connected = 1,
         last_seen_at = excluded.last_seen_at`,
      input.userId,
      input.displayName,
      role,
      now,
      now,
    );

    if (role === "HOST" && meta.room_status === "HOST_RECONNECTING") {
      this.ctx.storage.sql.exec(
        "UPDATE room_meta SET room_status = 'LIVE', host_disconnect_deadline = NULL WHERE id = 1",
      );
    }

    if (role === "HOST" || role === "CO_HOST" || role === "GUEST") {
      this.ctx.storage.sql.exec(
        "UPDATE stage_members SET connected = 1, disconnect_expires_at = NULL, updated_at = ? WHERE user_id = ?",
        now,
        input.userId,
      );
    }

    this.bumpRevision(now);
    const snapshot = this.buildSnapshot();
    this.broadcast({ type: "room.state_updated", snapshot });
    return ok({ snapshot, role });
  }

  async requestJoinStage(input: {
    userId: string;
    displayName: string;
  }): Promise<RoomResult<GuestJoinRequest>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status !== "LIVE") return fail(409, "ROOM_NOT_LIVE", "Room is not live");
    if (this.isBlocked(input.userId)) return fail(403, "USER_BLOCKED", "You are blocked from this room");

    const role = this.getEffectiveRole(input.userId, meta);
    if (role === "HOST" || role === "CO_HOST" || role === "GUEST") {
      return fail(409, "ALREADY_ON_STAGE", "User already holds a stage seat");
    }

    const existing = this.ctx.storage.sql
      .exec<{ id: string }>(
        "SELECT id FROM guest_join_requests WHERE user_id = ? AND status = 'PENDING'",
        input.userId,
      )
      .toArray()[0];
    if (existing) {
      return fail(409, "REQUEST_ALREADY_PENDING", "A pending stage request already exists");
    }

    const now = Date.now();
    const id = crypto.randomUUID();
    this.ctx.storage.sql.exec(
      `INSERT INTO guest_join_requests (id, user_id, display_name, status, created_at)
       VALUES (?, ?, ?, 'PENDING', ?)`,
      id,
      input.userId,
      input.displayName,
      now,
    );
    this.bumpRevision(now);
    const snapshot = this.buildSnapshot();
    this.broadcast({ type: "room.state_updated", snapshot });

    return ok({
      id,
      room_id: meta.room_id,
      user_id: input.userId,
      display_name: input.displayName,
      status: "PENDING",
      created_at: now,
      reviewed_at: null,
      reviewed_by: null,
    });
  }

  async reviewJoinRequest(input: {
    actorUserId: string;
    requestId: string;
    approve: boolean;
  }): Promise<RoomResult<{ snapshot: RoomStateSnapshot; approved: boolean }>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status === "ENDED") return fail(410, "ROOM_ENDED", "Room has ended");

    const actorRole = this.getEffectiveRole(input.actorUserId, meta);
    if (actorRole !== "HOST" && actorRole !== "CO_HOST") {
      return fail(403, "FORBIDDEN", "Only HOST or CO_HOST can review stage requests");
    }

    const reqRow = this.ctx.storage.sql
      .exec<{ id: string; user_id: string; display_name: string; status: string }>(
        "SELECT id, user_id, display_name, status FROM guest_join_requests WHERE id = ?",
        input.requestId,
      )
      .toArray()[0];

    if (!reqRow) return fail(404, "REQUEST_NOT_FOUND", "Join request not found");
    if (reqRow.status !== "PENDING") return fail(409, "REQUEST_ALREADY_REVIEWED", "Join request already handled");

    const now = Date.now();
    if (!input.approve) {
      this.ctx.storage.sql.exec(
        "UPDATE guest_join_requests SET status = 'REJECTED', reviewed_at = ?, reviewed_by = ? WHERE id = ?",
        now,
        input.actorUserId,
        input.requestId,
      );
      this.bumpRevision(now);
      const snapshot = this.buildSnapshot();
      this.broadcast({ type: "room.state_updated", snapshot });
      return ok({ snapshot, approved: false });
    }

    // Synchronous check + reserve inside DO single-threaded SQLite transaction (no await between check & insert)
    const countRow = this.ctx.storage.sql
      .exec<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM stage_members WHERE state != 'DEMOTING'")
      .one();
    if (countRow.cnt >= meta.stage_capacity) {
      return fail(409, "STAGE_FULL", `Stage capacity (${meta.stage_capacity}) reached`);
    }

    const alreadySeated = this.ctx.storage.sql
      .exec<{ user_id: string }>("SELECT user_id FROM stage_members WHERE user_id = ?", reqRow.user_id)
      .toArray()[0];
    if (alreadySeated) {
      return fail(409, "ALREADY_ON_STAGE", "User already on stage");
    }

    const slot = this.nextAvailableSlot(meta.stage_capacity);
    if (slot === null) {
      return fail(409, "STAGE_FULL", "No free stage slots");
    }

    this.ctx.storage.sql.exec(
      "UPDATE guest_join_requests SET status = 'APPROVED', reviewed_at = ?, reviewed_by = ? WHERE id = ?",
      now,
      input.actorUserId,
      input.requestId,
    );
    this.ctx.storage.sql.exec(
      `INSERT INTO stage_members (
        user_id, display_name, role, state, slot_index, connected, seat_epoch, promoting_expires_at, updated_at
      ) VALUES (?, ?, 'GUEST', 'PROMOTING', ?, 1, 1, ?, ?)`,
      reqRow.user_id,
      reqRow.display_name,
      slot,
      now + PROMOTING_LEASE_MS,
      now,
    );
    this.ctx.storage.sql.exec(
      "UPDATE participants SET role = 'GUEST' WHERE user_id = ?",
      reqRow.user_id,
    );

    this.bumpRevision(now);
    await this.scheduleNextAlarm();
    const snapshot = this.buildSnapshot();
    this.broadcast({ type: "room.state_updated", snapshot });
    return ok({ snapshot, approved: true });
  }

  async inviteGuest(input: {
    actorUserId: string;
    inviteeUserId: string;
    ttlSeconds: number;
  }): Promise<RoomResult<{ invitation: GuestInvitation; nonce: string }>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status !== "LIVE") return fail(409, "ROOM_NOT_LIVE", "Room must be LIVE to invite guests");

    const actorRole = this.getEffectiveRole(input.actorUserId, meta);
    if (actorRole !== "HOST" && actorRole !== "CO_HOST") {
      return fail(403, "FORBIDDEN", "Only HOST or CO_HOST can invite guests");
    }
    if (this.isBlocked(input.inviteeUserId)) {
      return fail(403, "USER_BLOCKED", "Target user is blocked");
    }

    const countRow = this.ctx.storage.sql
      .exec<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM stage_members WHERE state != 'DEMOTING'")
      .one();
    if (countRow.cnt >= meta.stage_capacity) {
      return fail(409, "STAGE_FULL", "Stage capacity is full");
    }

    const rawNonce = generateOpaqueNonce(24);
    const nonceHash = await sha256Hex(rawNonce);
    const now = Date.now();
    const expiresAt = now + input.ttlSeconds * 1000;
    const id = crypto.randomUUID();

    this.ctx.storage.sql.exec(
      `INSERT INTO guest_invitations (
        id, inviter_user_id, invitee_user_id, nonce_hash, status, expires_at, created_at
      ) VALUES (?, ?, ?, ?, 'PENDING', ?, ?)`,
      id,
      input.actorUserId,
      input.inviteeUserId,
      nonceHash,
      expiresAt,
      now,
    );

    const invitation: GuestInvitation = {
      id,
      room_id: meta.room_id,
      inviter_user_id: input.actorUserId,
      invitee_user_id: input.inviteeUserId,
      status: "PENDING",
      expires_at: expiresAt,
      created_at: now,
      responded_at: null,
    };

    this.bumpRevision(now);
    await this.scheduleNextAlarm();
    this.broadcast({ type: "stage.invitation", invitation, nonce: rawNonce }, input.inviteeUserId);
    this.broadcast({ type: "room.state_updated", snapshot: this.buildSnapshot() });
    return ok({ invitation, nonce: rawNonce });
  }

  async respondInvitation(input: {
    userId: string;
    displayName: string;
    invitationId: string;
    nonce: string;
    accept: boolean;
  }): Promise<RoomResult<{ snapshot: RoomStateSnapshot; accepted: boolean }>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status !== "LIVE") return fail(409, "ROOM_NOT_LIVE", "Room is not live");

    const providedHash = await sha256Hex(input.nonce);
    const inv = this.ctx.storage.sql
      .exec<{
        id: string;
        invitee_user_id: string;
        nonce_hash: string;
        status: string;
        expires_at: number;
      }>("SELECT id, invitee_user_id, nonce_hash, status, expires_at FROM guest_invitations WHERE id = ?", input.invitationId)
      .toArray()[0];

    if (!inv) return fail(404, "INVITATION_NOT_FOUND", "Invitation not found");
    if (inv.invitee_user_id !== input.userId) return fail(403, "FORBIDDEN", "Invitation belongs to another user");
    if (inv.status !== "PENDING") return fail(409, "INVITATION_ALREADY_USED", "Invitation is no longer pending");
    if (Date.now() > inv.expires_at) {
      this.ctx.storage.sql.exec("UPDATE guest_invitations SET status = 'EXPIRED' WHERE id = ?", inv.id);
      return fail(403, "INVITATION_EXPIRED", "Invitation has expired");
    }
    if (inv.nonce_hash !== providedHash) {
      return fail(403, "INVALID_INVITATION_NONCE", "Invalid invitation nonce");
    }

    const now = Date.now();
    if (!input.accept) {
      this.ctx.storage.sql.exec(
        "UPDATE guest_invitations SET status = 'REJECTED', responded_at = ? WHERE id = ?",
        now,
        inv.id,
      );
      this.bumpRevision(now);
      const snapshot = this.buildSnapshot();
      this.broadcast({ type: "room.state_updated", snapshot });
      return ok({ snapshot, accepted: false });
    }

    const countRow = this.ctx.storage.sql
      .exec<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM stage_members WHERE state != 'DEMOTING'")
      .one();
    if (countRow.cnt >= meta.stage_capacity) {
      return fail(409, "STAGE_FULL", "Stage capacity reached");
    }

    const slot = this.nextAvailableSlot(meta.stage_capacity);
    if (slot === null) return fail(409, "STAGE_FULL", "No free stage slots");

    this.ctx.storage.sql.exec(
      "UPDATE guest_invitations SET status = 'ACCEPTED', responded_at = ? WHERE id = ?",
      now,
      inv.id,
    );
    this.ctx.storage.sql.exec(
      `INSERT INTO stage_members (
        user_id, display_name, role, state, slot_index, connected, seat_epoch, promoting_expires_at, updated_at
      ) VALUES (?, ?, 'GUEST', 'PROMOTING', ?, 1, 1, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        state = 'PROMOTING',
        seat_epoch = stage_members.seat_epoch + 1,
        promoting_expires_at = excluded.promoting_expires_at,
        updated_at = excluded.updated_at`,
      input.userId,
      input.displayName,
      slot,
      now + PROMOTING_LEASE_MS,
      now,
    );
    this.ctx.storage.sql.exec("UPDATE participants SET role = 'GUEST' WHERE user_id = ?", input.userId);

    this.bumpRevision(now);
    await this.scheduleNextAlarm();
    const snapshot = this.buildSnapshot();
    this.broadcast({ type: "room.state_updated", snapshot });
    return ok({ snapshot, accepted: true });
  }

  async authorizePublishSession(input: { userId: string }): Promise<RoomResult<{ seatEpoch: number; role: RoomRole }>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status === "ENDED") return fail(410, "ROOM_ENDED", "Room has ended");
    if (this.isBlocked(input.userId)) return fail(403, "USER_BLOCKED", "User is blocked");

    const stage = this.ctx.storage.sql
      .exec<StageMemberRow>(
        "SELECT * FROM stage_members WHERE user_id = ? AND state IN ('PROMOTING', 'ON_STAGE')",
        input.userId,
      )
      .toArray()[0];

    if (!stage) {
      return fail(403, "PUBLISH_FORBIDDEN", "Only authorized stage members may publish media");
    }
    return ok({ seatEpoch: stage.seat_epoch, role: stage.role as RoomRole });
  }

  async registerSessionOwnership(input: {
    sessionId: string;
    userId: string;
    sessionKind: "pub" | "sub";
  }): Promise<RoomResult<void>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    const now = Date.now();
    this.ctx.storage.sql.exec(
      `INSERT INTO session_ownership (
         session_id, user_id, session_kind, status, in_flight_until, pending_renegotiation, lock_epoch, created_at
       ) VALUES (?, ?, ?, 'active', NULL, 0, 0, ?)
       ON CONFLICT(session_id) DO UPDATE SET
         user_id = excluded.user_id,
         status = 'active',
         in_flight_until = NULL,
         pending_renegotiation = 0`,
      input.sessionId,
      input.userId,
      input.sessionKind,
      now,
    );
    if (input.sessionKind === "pub") {
      this.ctx.storage.sql.exec(
        "UPDATE stage_members SET pub_session_id = ?, updated_at = ? WHERE user_id = ?",
        input.sessionId,
        now,
        input.userId,
      );
    }
    return ok(undefined);
  }

  async verifySessionOwner(input: { sessionId: string; userId: string }): Promise<RoomResult<{ sessionKind: "pub" | "sub"; status: string }>> {
    const row = this.ctx.storage.sql
      .exec<{ user_id: string; session_kind: string; status: string }>(
        "SELECT user_id, session_kind, status FROM session_ownership WHERE session_id = ?",
        input.sessionId,
      )
      .toArray()[0];
    if (!row) return fail(404, "SESSION_NOT_FOUND", "Unknown media session for this room");
    if (row.user_id !== input.userId) return fail(403, "FORBIDDEN", "Session does not belong to caller");
    if (row.status !== "active") return fail(410, "SFU_SESSION_EXPIRED", "Media session is closed; create a new session");
    return ok({ sessionKind: row.session_kind as "pub" | "sub", status: row.status });
  }

  async beginSessionMutation(input: {
    sessionId: string;
    userId: string;
    requiredKind?: "pub" | "sub";
    allowDuringPendingRenegotiation?: boolean;
  }): Promise<RoomResult<{ sessionKind: "pub" | "sub"; lockEpoch: number }>> {
    const row = this.ctx.storage.sql
      .exec<{
        user_id: string;
        session_kind: string;
        status: string;
        in_flight_until: number | null;
        pending_renegotiation: number;
        lock_epoch: number;
      }>(
        "SELECT user_id, session_kind, status, in_flight_until, pending_renegotiation, lock_epoch FROM session_ownership WHERE session_id = ?",
        input.sessionId,
      )
      .toArray()[0];

    if (!row) return fail(404, "SESSION_NOT_FOUND", "Unknown media session for this room");
    if (row.user_id !== input.userId) return fail(403, "FORBIDDEN", "Session does not belong to caller");
    if (row.status !== "active") return fail(410, "SFU_SESSION_EXPIRED", "Media session is closed; recreate session");
    if (input.requiredKind && row.session_kind !== input.requiredKind) {
      return fail(403, "FORBIDDEN", `Operation invalid on ${row.session_kind} session`);
    }

    const now = Date.now();
    if (!input.allowDuringPendingRenegotiation && row.pending_renegotiation === 1) {
      return fail(409, "RENEGOTIATION_PENDING", "Session has a pending SDP renegotiation; complete /renegotiate first");
    }
    if (row.in_flight_until !== null && row.in_flight_until > now) {
      return fail(409, "SESSION_BUSY", "Another negotiation is in progress on this session");
    }

    const nextEpoch = row.lock_epoch + 1;
    this.ctx.storage.sql.exec(
      "UPDATE session_ownership SET in_flight_until = ?, lock_epoch = ? WHERE session_id = ?",
      now + 15_000,
      nextEpoch,
      input.sessionId,
    );
    return ok({ sessionKind: row.session_kind as "pub" | "sub", lockEpoch: nextEpoch });
  }

  async releaseSessionMutation(input: {
    sessionId: string;
    lockEpoch: number;
    pendingRenegotiation?: boolean;
  }): Promise<RoomResult<void>> {
    if (input.pendingRenegotiation !== undefined) {
      this.ctx.storage.sql.exec(
        "UPDATE session_ownership SET in_flight_until = NULL, pending_renegotiation = ? WHERE session_id = ? AND lock_epoch = ?",
        input.pendingRenegotiation ? 1 : 0,
        input.sessionId,
        input.lockEpoch,
      );
    } else {
      this.ctx.storage.sql.exec(
        "UPDATE session_ownership SET in_flight_until = NULL WHERE session_id = ? AND lock_epoch = ?",
        input.sessionId,
        input.lockEpoch,
      );
    }
    return ok(undefined);
  }

  async completeSessionRenegotiation(input: {
    sessionId: string;
    userId: string;
    lockEpoch: number;
    ok: boolean;
  }): Promise<RoomResult<void>> {
    const now = Date.now();
    if (input.ok) {
      this.ctx.storage.sql.exec(
        "UPDATE session_ownership SET pending_renegotiation = 0, in_flight_until = NULL WHERE session_id = ? AND user_id = ? AND lock_epoch = ?",
        input.sessionId,
        input.userId,
        input.lockEpoch,
      );
    } else {
      await this.invalidateMediaSession({ sessionId: input.sessionId, userId: input.userId });
      void now;
    }
    return ok(undefined);
  }

  async invalidateMediaSession(input: {
    sessionId: string;
    userId?: string;
  }): Promise<RoomResult<void>> {
    const row = this.ctx.storage.sql
      .exec<{ user_id: string; session_kind: string }>(
        "SELECT user_id, session_kind FROM session_ownership WHERE session_id = ?",
        input.sessionId,
      )
      .toArray()[0];
    if (!row) return fail(404, "SESSION_NOT_FOUND", "Session not found");
    if (input.userId && row.user_id !== input.userId) {
      return fail(403, "FORBIDDEN", "Session belongs to another user");
    }

    const now = Date.now();
    this.ctx.storage.sql.exec(
      "UPDATE session_ownership SET status = 'closed', in_flight_until = NULL, pending_renegotiation = 0 WHERE session_id = ?",
      input.sessionId,
    );
    this.ctx.storage.sql.exec(
      "UPDATE session_subscriptions SET status = 'inactive', updated_at = ? WHERE session_id = ?",
      now,
      input.sessionId,
    );

    if (row.session_kind === "pub") {
      const activeCount = this.ctx.storage.sql
        .exec<{ cnt: number }>(
          "SELECT COUNT(*) AS cnt FROM media_publications WHERE pub_session_id = ? AND status = 'active'",
          input.sessionId,
        )
        .one().cnt;
      if (activeCount > 0) {
        this.ctx.storage.sql.exec(
          "UPDATE media_publications SET status = 'inactive', updated_at = ? WHERE pub_session_id = ?",
          now,
          input.sessionId,
        );
        this.bumpRevision(now);
        this.broadcast({ type: "room.state_updated", snapshot: this.buildSnapshot() });
      }
    }
    return ok(undefined);
  }

  async closePublishedTracks(input: {
    userId: string;
    sessionId: string;
    mids: string[];
  }): Promise<RoomResult<RoomStateSnapshot>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    const now = Date.now();
    for (const mid of input.mids) {
      this.ctx.storage.sql.exec(
        "UPDATE media_publications SET status = 'inactive', updated_at = ? WHERE user_id = ? AND pub_session_id = ? AND mid = ?",
        now,
        input.userId,
        input.sessionId,
        mid,
      );
    }
    this.bumpRevision(now);
    const snapshot = this.buildSnapshot();
    this.broadcast({ type: "room.state_updated", snapshot });
    return ok(snapshot);
  }

  async commitPublications(input: {
    userId: string;
    pubSessionId: string;
    tracks: Array<{ trackName: string; mid: string; kind: "audio" | "video"; rids: string[] }>;
  }): Promise<RoomResult<RoomStateSnapshot>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status === "ENDED") return fail(410, "ROOM_ENDED", "Room has ended");

    const stage = this.ctx.storage.sql
      .exec<StageMemberRow>(
        "SELECT * FROM stage_members WHERE user_id = ? AND state IN ('PROMOTING', 'ON_STAGE')",
        input.userId,
      )
      .toArray()[0];
    if (!stage) {
      return fail(403, "PUBLISH_FORBIDDEN", "User no longer holds an active stage seat");
    }

    const now = Date.now();
    // Mark previous publications for this user inactive if pubSessionId changed
    this.ctx.storage.sql.exec(
      "UPDATE media_publications SET status = 'inactive', updated_at = ? WHERE user_id = ? AND pub_session_id != ?",
      now,
      input.userId,
      input.pubSessionId,
    );

    for (const track of input.tracks) {
      const id = `${input.pubSessionId}:${track.mid}`;
      this.ctx.storage.sql.exec(
        `INSERT INTO media_publications (id, user_id, pub_session_id, track_name, kind, mid, status, rids_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           track_name = excluded.track_name,
           kind = excluded.kind,
           status = 'active',
           rids_json = excluded.rids_json,
           updated_at = excluded.updated_at`,
        id,
        input.userId,
        input.pubSessionId,
        track.trackName,
        track.kind,
        track.mid,
        JSON.stringify(track.rids),
        now,
      );
    }

    this.ctx.storage.sql.exec(
      `UPDATE stage_members
       SET state = 'ON_STAGE', pub_session_id = ?, connected = 1, promoting_expires_at = NULL, disconnect_expires_at = NULL, updated_at = ?
       WHERE user_id = ?`,
      input.pubSessionId,
      now,
      input.userId,
    );

    if (
      input.userId === meta.host_user_id &&
      (meta.room_status === "INITIALIZING" || meta.room_status === "HOST_RECONNECTING")
    ) {
      this.ctx.storage.sql.exec(
        "UPDATE room_meta SET room_status = 'LIVE', host_disconnect_deadline = NULL WHERE id = 1",
      );
    }

    this.bumpRevision(now);
    await this.scheduleNextAlarm();
    const snapshot = this.buildSnapshot();
    this.broadcast({ type: "room.state_updated", snapshot });
    return ok(snapshot);
  }

  async getAuthorizedSubscriptions(input: {
    userId: string;
    preferredRid?: string;
  }): Promise<RoomResult<{ tracks: AuthorizedRemoteTrack[]; snapshot: RoomStateSnapshot }>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status === "ENDED") return fail(410, "ROOM_ENDED", "Room has ended");
    if (this.isBlocked(input.userId)) return fail(403, "USER_BLOCKED", "User is blocked");

    const snapshot = this.buildSnapshot();
    const role = this.getEffectiveRole(input.userId, meta);
    const tracks = resolveAuthorizedTracks({
      viewerRole: role,
      viewerUserId: input.userId,
      hostUserId: meta.host_user_id,
      activeSpeakerUserId: meta.active_speaker_user_id,
      policy: meta.audience_subscription_policy as AudienceSubscriptionPolicy,
      publications: snapshot.media_publications,
      ...(input.preferredRid ? { preferredRid: input.preferredRid } : {}),
    });
    return ok({ tracks, snapshot });
  }

  private readActiveSessionSubscriptions(sessionId: string): SubscribedTrackMapping[] {
    return this.ctx.storage.sql
      .exec<{
        publisher_user_id: string;
        publisher_session_id: string;
        track_name: string;
        mid: string;
        kind: string;
        preferred_rid: string | null;
      }>(
        "SELECT publisher_user_id, publisher_session_id, track_name, mid, kind, preferred_rid FROM session_subscriptions WHERE session_id = ? AND status = 'active' ORDER BY updated_at ASC",
        sessionId,
      )
      .toArray()
      .map((r) => ({
        publisherUserId: r.publisher_user_id,
        publisherSessionId: r.publisher_session_id,
        trackName: r.track_name,
        mid: r.mid,
        kind: r.kind as "audio" | "video",
        ...(r.preferred_rid ? { preferredRid: r.preferred_rid } : {}),
      }));
  }

  async planSubscriptionSync(input: {
    sessionId: string;
    userId: string;
    preferredRid?: string;
  }): Promise<
    RoomResult<{
      hasChanges: boolean;
      lockEpoch: number;
      authorizedTracks: AuthorizedRemoteTrack[];
      subscribedTracks: SubscribedTrackMapping[];
      toAdd: AuthorizedRemoteTrack[];
      toRemove: ExistingRemoteSubscription[];
      toUpdate: Array<{ mid: string; preferredRid: string }>;
    }>
  > {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status === "ENDED") return fail(410, "ROOM_ENDED", "Room has ended");
    if (this.isBlocked(input.userId)) return fail(403, "USER_BLOCKED", "User is blocked");

    const own = this.ctx.storage.sql
      .exec<{
        user_id: string;
        session_kind: string;
        status: string;
        in_flight_until: number | null;
        pending_renegotiation: number;
        lock_epoch: number;
      }>(
        "SELECT user_id, session_kind, status, in_flight_until, pending_renegotiation, lock_epoch FROM session_ownership WHERE session_id = ?",
        input.sessionId,
      )
      .toArray()[0];

    if (!own) return fail(404, "SESSION_NOT_FOUND", "Unknown media session for this room");
    if (own.user_id !== input.userId) return fail(403, "FORBIDDEN", "Session does not belong to caller");
    if (own.status !== "active") return fail(410, "SFU_SESSION_EXPIRED", "Subscribe session closed; recreate session");
    if (own.session_kind !== "sub") return fail(403, "FORBIDDEN", "Cannot subscribe on a publish session");

    const snapshot = this.buildSnapshot();
    const role = this.getEffectiveRole(input.userId, meta);
    const authorizedTracks = resolveAuthorizedTracks({
      viewerRole: role,
      viewerUserId: input.userId,
      hostUserId: meta.host_user_id,
      activeSpeakerUserId: meta.active_speaker_user_id,
      policy: meta.audience_subscription_policy as AudienceSubscriptionPolicy,
      publications: snapshot.media_publications,
      ...(input.preferredRid ? { preferredRid: input.preferredRid } : {}),
    });

    const subscribedTracks = this.readActiveSessionSubscriptions(input.sessionId);
    const delta = computeSubscriptionDelta(
      authorizedTracks,
      subscribedTracks.map((s) => ({
        publisherSessionId: s.publisherSessionId,
        trackName: s.trackName,
        mid: s.mid,
        kind: s.kind,
        preferredRid: s.preferredRid ?? null,
      })),
    );

    const hasChanges =
      delta.toAdd.length > 0 || delta.toRemove.length > 0 || delta.toUpdate.length > 0;
    if (!hasChanges) {
      return ok({
        hasChanges: false,
        lockEpoch: 0,
        authorizedTracks,
        subscribedTracks,
        toAdd: [],
        toRemove: [],
        toUpdate: [],
      });
    }

    const now = Date.now();
    if (own.pending_renegotiation === 1) {
      return fail(409, "RENEGOTIATION_PENDING", "Session has a pending SDP renegotiation");
    }
    if (own.in_flight_until !== null && own.in_flight_until > now) {
      return fail(409, "SESSION_BUSY", "Subscription sync already in progress on this session");
    }

    const nextEpoch = own.lock_epoch + 1;
    this.ctx.storage.sql.exec(
      "UPDATE session_ownership SET in_flight_until = ?, lock_epoch = ? WHERE session_id = ?",
      now + 15_000,
      nextEpoch,
      input.sessionId,
    );

    return ok({
      hasChanges: true,
      lockEpoch: nextEpoch,
      authorizedTracks,
      subscribedTracks,
      toAdd: delta.toAdd,
      toRemove: delta.toRemove,
      toUpdate: delta.toUpdate,
    });
  }

  async commitSubscriptionSync(input: {
    sessionId: string;
    lockEpoch: number;
    removedMids: string[];
    addedTracks: Array<{
      publisherUserId: string;
      publisherSessionId: string;
      trackName: string;
      mid: string;
      kind: "audio" | "video";
      preferredRid?: string;
    }>;
    updatedTracks: Array<{ mid: string; preferredRid: string }>;
    pendingRenegotiation: boolean;
  }): Promise<RoomResult<{ subscribedTracks: SubscribedTrackMapping[] }>> {
    const now = Date.now();
    for (const mid of input.removedMids) {
      this.ctx.storage.sql.exec(
        "DELETE FROM session_subscriptions WHERE session_id = ? AND mid = ?",
        input.sessionId,
        mid,
      );
    }

    for (const track of input.addedTracks) {
      this.ctx.storage.sql.exec(
        `INSERT INTO session_subscriptions (
           session_id, publisher_user_id, publisher_session_id, track_name, mid, kind, preferred_rid, status, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
         ON CONFLICT(session_id, publisher_session_id, track_name) DO UPDATE SET
           mid = excluded.mid,
           kind = excluded.kind,
           preferred_rid = excluded.preferred_rid,
           status = 'active',
           updated_at = excluded.updated_at`,
        input.sessionId,
        track.publisherUserId,
        track.publisherSessionId,
        track.trackName,
        track.mid,
        track.kind,
        track.preferredRid ?? null,
        now,
      );
    }

    for (const upd of input.updatedTracks) {
      this.ctx.storage.sql.exec(
        "UPDATE session_subscriptions SET preferred_rid = ?, updated_at = ? WHERE session_id = ? AND mid = ?",
        upd.preferredRid,
        now,
        input.sessionId,
        upd.mid,
      );
    }

    this.ctx.storage.sql.exec(
      "UPDATE session_ownership SET in_flight_until = NULL, pending_renegotiation = ? WHERE session_id = ? AND lock_epoch = ?",
      input.pendingRenegotiation ? 1 : 0,
      input.sessionId,
      input.lockEpoch,
    );

    return ok({ subscribedTracks: this.readActiveSessionSubscriptions(input.sessionId) });
  }

  private removeStageSeatSync(targetUserId: string, now: number): { pubSessionId: string | null; mids: string[] } {
    const stage = this.ctx.storage.sql
      .exec<StageMemberRow>("SELECT * FROM stage_members WHERE user_id = ?", targetUserId)
      .toArray()[0];

    const pubs = this.ctx.storage.sql
      .exec<{ pub_session_id: string; mid: string }>(
        "SELECT pub_session_id, mid FROM media_publications WHERE user_id = ? AND status = 'active'",
        targetUserId,
      )
      .toArray();

    this.ctx.storage.sql.exec(
      "UPDATE media_publications SET status = 'inactive', updated_at = ? WHERE user_id = ?",
      now,
      targetUserId,
    );
    this.ctx.storage.sql.exec("DELETE FROM stage_members WHERE user_id = ?", targetUserId);
    this.ctx.storage.sql.exec(
      "UPDATE participants SET role = CASE WHEN user_id = ? THEN 'HOST' ELSE 'VIEWER' END WHERE user_id = ?",
      this.getMeta()?.host_user_id ?? "",
      targetUserId,
    );

    const pubSessionId = stage?.pub_session_id ?? pubs[0]?.pub_session_id ?? null;
    const mids = pubs.map((p) => p.mid);
    return { pubSessionId, mids };
  }

  async leaveStage(input: {
    userId: string;
  }): Promise<RoomResult<{ snapshot: RoomStateSnapshot; cleanup: { pubSessionId: string | null; mids: string[] } }>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (input.userId === meta.host_user_id) {
      return fail(409, "HOST_CANNOT_LEAVE_STAGE", "Host must end the room instead of leaving stage");
    }

    const stage = this.ctx.storage.sql
      .exec<StageMemberRow>("SELECT * FROM stage_members WHERE user_id = ?", input.userId)
      .toArray()[0];
    if (!stage) return fail(404, "NOT_ON_STAGE", "Caller is not on stage");

    const now = Date.now();
    const cleanup = this.removeStageSeatSync(input.userId, now);
    this.bumpRevision(now);
    const snapshot = this.buildSnapshot();
    this.broadcast({ type: "room.state_updated", snapshot });
    return ok({ snapshot, cleanup });
  }

  async removeGuest(input: {
    actorUserId: string;
    targetUserId: string;
    reason?: string;
  }): Promise<RoomResult<{ snapshot: RoomStateSnapshot; cleanup: { pubSessionId: string | null; mids: string[] } }>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (input.targetUserId === meta.host_user_id) {
      return fail(403, "FORBIDDEN", "Cannot remove room host");
    }

    const actorRole = this.getEffectiveRole(input.actorUserId, meta);
    if (actorRole !== "HOST" && actorRole !== "CO_HOST") {
      return fail(403, "FORBIDDEN", "Only HOST or CO_HOST can remove stage guests");
    }

    const targetStage = this.ctx.storage.sql
      .exec<StageMemberRow>("SELECT * FROM stage_members WHERE user_id = ?", input.targetUserId)
      .toArray()[0];
    if (!targetStage) return fail(404, "NOT_ON_STAGE", "Target user is not on stage");
    if (actorRole === "CO_HOST" && targetStage.role === "CO_HOST") {
      return fail(403, "FORBIDDEN", "CO_HOST cannot remove another CO_HOST");
    }

    const now = Date.now();
    const cleanup = this.removeStageSeatSync(input.targetUserId, now);
    this.bumpRevision(now);
    const snapshot = this.buildSnapshot();
    this.broadcast({
      type: "stage.removed",
      targetUserId: input.targetUserId,
      ...(input.reason ? { reason: input.reason } : {}),
    });
    this.broadcast({ type: "room.state_updated", snapshot });
    return ok({ snapshot, cleanup });
  }

  async setGuestMediaMuted(input: {
    actorUserId: string;
    targetUserId: string;
    audioMuted?: boolean;
    videoMuted?: boolean;
  }): Promise<RoomResult<RoomStateSnapshot>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");

    const actorRole = this.getEffectiveRole(input.actorUserId, meta);
    if (actorRole !== "HOST" && actorRole !== "CO_HOST" && actorRole !== "MODERATOR") {
      return fail(403, "FORBIDDEN", "Insufficient permissions to mute stage guest");
    }
    if (input.targetUserId === meta.host_user_id && input.actorUserId !== meta.host_user_id) {
      return fail(403, "FORBIDDEN", "Cannot mute room host");
    }

    const target = this.ctx.storage.sql
      .exec<StageMemberRow>("SELECT * FROM stage_members WHERE user_id = ?", input.targetUserId)
      .toArray()[0];
    if (!target) return fail(404, "NOT_ON_STAGE", "Target user is not on stage");

    const nextAudio = input.audioMuted ?? target.host_muted_audio === 1;
    const nextVideo = input.videoMuted ?? target.host_muted_video === 1;
    const now = Date.now();
    this.ctx.storage.sql.exec(
      "UPDATE stage_members SET host_muted_audio = ?, host_muted_video = ?, updated_at = ? WHERE user_id = ?",
      nextAudio ? 1 : 0,
      nextVideo ? 1 : 0,
      now,
      input.targetUserId,
    );
    this.bumpRevision(now);
    const snapshot = this.buildSnapshot();
    this.broadcast({
      type: "stage.media_control",
      targetUserId: input.targetUserId,
      hostMutedAudio: nextAudio,
      hostMutedVideo: nextVideo,
    });
    this.broadcast({ type: "room.state_updated", snapshot });
    return ok(snapshot);
  }

  async sendChatMessage(input: {
    userId: string;
    displayName: string;
    body: string;
  }): Promise<RoomResult<ChatMessage>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status === "ENDED") return fail(410, "ROOM_ENDED", "Room has ended");
    if (this.isBlocked(input.userId)) return fail(403, "USER_BLOCKED", "User is blocked");

    const now = Date.now();
    const rl = this.ctx.storage.sql
      .exec<{ window_start: number; count: number }>(
        "SELECT window_start, count FROM chat_rate_limits WHERE user_id = ?",
        input.userId,
      )
      .toArray()[0];

    if (rl && now - rl.window_start < CHAT_WINDOW_MS) {
      if (rl.count >= CHAT_MAX_PER_WINDOW) {
        return fail(429, "CHAT_RATE_LIMITED", "Too many chat messages; slow down");
      }
      this.ctx.storage.sql.exec(
        "UPDATE chat_rate_limits SET count = count + 1 WHERE user_id = ?",
        input.userId,
      );
    } else {
      this.ctx.storage.sql.exec(
        `INSERT INTO chat_rate_limits (user_id, window_start, count) VALUES (?, ?, 1)
         ON CONFLICT(user_id) DO UPDATE SET window_start = excluded.window_start, count = 1`,
        input.userId,
        now,
      );
    }

    const role = this.getEffectiveRole(input.userId, meta);
    const message: ChatMessage = {
      id: crypto.randomUUID(),
      room_id: meta.room_id,
      user_id: input.userId,
      display_name: input.displayName,
      role,
      body: input.body,
      status: "VISIBLE",
      deleted_by: null,
      created_at: now,
    };

    this.ctx.storage.sql.exec(
      `INSERT INTO chat_messages (id, user_id, display_name, role, body, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'VISIBLE', ?)`,
      message.id,
      message.user_id,
      message.display_name,
      message.role,
      message.body,
      message.created_at,
    );

    this.broadcast({ type: "chat.message", message });
    return ok(message);
  }

  async deleteChatMessage(input: {
    actorUserId: string;
    messageId: string;
  }): Promise<RoomResult<{ messageId: string }>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    const actorRole = this.getEffectiveRole(input.actorUserId, meta);
    if (actorRole !== "HOST" && actorRole !== "CO_HOST" && actorRole !== "MODERATOR") {
      return fail(403, "FORBIDDEN", "Only HOST, CO_HOST, or MODERATOR can delete chat messages");
    }

    const row = this.ctx.storage.sql
      .exec<{ id: string }>("SELECT id FROM chat_messages WHERE id = ?", input.messageId)
      .toArray()[0];
    if (!row) return fail(404, "MESSAGE_NOT_FOUND", "Chat message not found");

    this.ctx.storage.sql.exec(
      "UPDATE chat_messages SET status = 'DELETED', deleted_by = ? WHERE id = ?",
      input.actorUserId,
      input.messageId,
    );
    this.broadcast({ type: "chat.deleted", messageId: input.messageId, deletedBy: input.actorUserId });
    return ok({ messageId: input.messageId });
  }

  async assignRole(input: {
    actorUserId: string;
    targetUserId: string;
    role: "CO_HOST" | "MODERATOR" | "VIEWER" | "GUEST";
  }): Promise<RoomResult<RoomStateSnapshot>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status === "ENDED") return fail(410, "ROOM_ENDED", "Room has ended");
    if (input.actorUserId !== meta.host_user_id) {
      return fail(403, "FORBIDDEN", "Only HOST may assign room roles");
    }
    if (input.targetUserId === meta.host_user_id) {
      return fail(403, "FORBIDDEN", "Cannot reassign HOST role");
    }

    const now = Date.now();
    if (input.role === "MODERATOR") {
      this.ctx.storage.sql.exec(
        `INSERT INTO moderator_permissions (user_id, can_delete_chat, can_mute_guest, can_kick_viewer, granted_by, granted_at)
         VALUES (?, 1, 1, 1, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET granted_by = excluded.granted_by, granted_at = excluded.granted_at`,
        input.targetUserId,
        input.actorUserId,
        now,
      );
      this.ctx.storage.sql.exec(
        "UPDATE participants SET role = 'MODERATOR' WHERE user_id = ?",
        input.targetUserId,
      );
    } else if (input.role === "VIEWER") {
      this.ctx.storage.sql.exec("DELETE FROM moderator_permissions WHERE user_id = ?", input.targetUserId);
      const stage = this.ctx.storage.sql
        .exec<{ user_id: string }>("SELECT user_id FROM stage_members WHERE user_id = ?", input.targetUserId)
        .toArray()[0];
      if (!stage) {
        this.ctx.storage.sql.exec(
          "UPDATE participants SET role = 'VIEWER' WHERE user_id = ?",
          input.targetUserId,
        );
      }
    } else if (input.role === "CO_HOST" || input.role === "GUEST") {
      const stage = this.ctx.storage.sql
        .exec<StageMemberRow>("SELECT * FROM stage_members WHERE user_id = ?", input.targetUserId)
        .toArray()[0];
      if (!stage) {
        return fail(409, "NOT_ON_STAGE", "User must hold a stage seat before assigning CO_HOST/GUEST");
      }
      this.ctx.storage.sql.exec(
        "UPDATE stage_members SET role = ?, updated_at = ? WHERE user_id = ?",
        input.role,
        now,
        input.targetUserId,
      );
      this.ctx.storage.sql.exec(
        "UPDATE participants SET role = ? WHERE user_id = ?",
        input.role,
        input.targetUserId,
      );
    }

    this.bumpRevision(now);
    const snapshot = this.buildSnapshot();
    this.broadcast({ type: "room.state_updated", snapshot });
    return ok(snapshot);
  }

  async blockUser(input: {
    actorUserId: string;
    targetUserId: string;
    reason?: string;
  }): Promise<RoomResult<{ snapshot: RoomStateSnapshot; cleanup: { pubSessionId: string | null; mids: string[] } }>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (input.targetUserId === meta.host_user_id) {
      return fail(403, "FORBIDDEN", "Cannot block room host");
    }

    const actorRole = this.getEffectiveRole(input.actorUserId, meta);
    const targetRole = this.getEffectiveRole(input.targetUserId, meta);
    if (actorRole !== "HOST" && actorRole !== "CO_HOST" && actorRole !== "MODERATOR") {
      return fail(403, "FORBIDDEN", "Insufficient permissions to block user");
    }
    if (actorRole === "CO_HOST" && targetRole === "CO_HOST") {
      return fail(403, "FORBIDDEN", "CO_HOST cannot block another CO_HOST");
    }
    if (actorRole === "MODERATOR" && (targetRole === "CO_HOST" || targetRole === "MODERATOR")) {
      return fail(403, "FORBIDDEN", "MODERATOR cannot block CO_HOST or MODERATOR");
    }

    const now = Date.now();
    this.ctx.storage.sql.exec(
      `INSERT INTO blocked_users (user_id, blocked_by, reason, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET blocked_by = excluded.blocked_by, reason = excluded.reason`,
      input.targetUserId,
      input.actorUserId,
      input.reason ?? null,
      now,
    );
    this.ctx.storage.sql.exec("DELETE FROM moderator_permissions WHERE user_id = ?", input.targetUserId);
    const cleanup = this.removeStageSeatSync(input.targetUserId, now);
    this.ctx.storage.sql.exec(
      "UPDATE participants SET connected = 0, role = 'VIEWER' WHERE user_id = ?",
      input.targetUserId,
    );

    this.bumpRevision(now);
    const snapshot = this.buildSnapshot();
    this.broadcast({
      type: "user.blocked",
      userId: input.targetUserId,
      ...(input.reason ? { reason: input.reason } : {}),
    });
    this.broadcast({ type: "room.state_updated", snapshot });

    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (att?.userId === input.targetUserId) {
        try {
          ws.close(4003, input.reason ?? "Blocked from room");
        } catch {
          // Ignore closed socket
        }
      }
    }

    return ok({ snapshot, cleanup });
  }

  async forceEndByAdmin(input: {
    reason: string;
  }): Promise<RoomResult<{ snapshot: RoomStateSnapshot; cleanupSessions: Array<{ sessionId: string; mids: string[] }> }>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status === "ENDED") {
      return ok({ snapshot: this.buildSnapshot(), cleanupSessions: [] });
    }
    return ok(this.performRoomEnd(input.reason));
  }

  async endRoom(input: {
    actorUserId: string;
    reason?: string;
  }): Promise<RoomResult<{ snapshot: RoomStateSnapshot; cleanupSessions: Array<{ sessionId: string; mids: string[] }> }>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    const actorRole = this.getEffectiveRole(input.actorUserId, meta);
    if (actorRole !== "HOST") {
      return fail(403, "FORBIDDEN", "Only HOST may end the livestream room");
    }
    return ok(this.performRoomEnd(input.reason ?? "Ended by host"));
  }

  private performRoomEnd(reason: string): {
    snapshot: RoomStateSnapshot;
    cleanupSessions: Array<{ sessionId: string; mids: string[] }>;
  } {
    const now = Date.now();
    const activePubs = this.ctx.storage.sql
      .exec<{ pub_session_id: string; mid: string }>(
        "SELECT pub_session_id, mid FROM media_publications WHERE status = 'active'",
      )
      .toArray();

    const bySession = new Map<string, string[]>();
    for (const p of activePubs) {
      const list = bySession.get(p.pub_session_id) ?? [];
      list.push(p.mid);
      bySession.set(p.pub_session_id, list);
    }

    this.ctx.storage.sql.exec(
      "UPDATE room_meta SET room_status = 'ENDED', ended_at = ?, host_disconnect_deadline = NULL WHERE id = 1",
      now,
    );
    this.ctx.storage.sql.exec(
      "UPDATE media_publications SET status = 'inactive', updated_at = ? WHERE status = 'active'",
      now,
    );
    this.ctx.storage.sql.exec("DELETE FROM stage_members");
    this.ctx.storage.sql.exec("UPDATE participants SET connected = 0");
    const meta = this.getMeta()!;
    this.bumpRevision(now);
    const snapshot = this.buildSnapshot();

    this.broadcast({ type: "room.ended", roomId: meta.room_id, reason });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(1000, reason);
      } catch {
        // Ignore already-closed sockets
      }
    }

    return {
      snapshot,
      cleanupSessions: Array.from(bySession.entries()).map(([sessionId, mids]) => ({
        sessionId,
        mids,
      })),
    };
  }

  async handleParticipantDisconnect(input: { userId: string }): Promise<RoomResult<RoomStateSnapshot>> {
    const meta = this.getMeta();
    if (!meta) return fail(404, "ROOM_NOT_FOUND", "Room does not exist");
    if (meta.room_status === "ENDED") return ok(this.buildSnapshot());

    const now = Date.now();
    this.ctx.storage.sql.exec(
      "UPDATE participants SET connected = 0, last_seen_at = ? WHERE user_id = ?",
      now,
      input.userId,
    );

    if (input.userId === meta.host_user_id && meta.room_status === "LIVE") {
      const graceSeconds = Number(this.env.HOST_RECONNECT_GRACE_SECONDS || "45");
      const deadline = now + graceSeconds * 1000;
      this.ctx.storage.sql.exec(
        "UPDATE room_meta SET room_status = 'HOST_RECONNECTING', host_disconnect_deadline = ? WHERE id = 1",
        deadline,
      );
      this.ctx.storage.sql.exec(
        "UPDATE stage_members SET connected = 0, updated_at = ? WHERE user_id = ?",
        now,
        input.userId,
      );
    } else {
      const stage = this.ctx.storage.sql
        .exec<StageMemberRow>("SELECT * FROM stage_members WHERE user_id = ?", input.userId)
        .toArray()[0];
      if (stage) {
        this.ctx.storage.sql.exec(
          "UPDATE stage_members SET connected = 0, disconnect_expires_at = ?, updated_at = ? WHERE user_id = ?",
          now + GUEST_DISCONNECT_GRACE_MS,
          now,
          input.userId,
        );
      }
    }

    this.bumpRevision(now);
    await this.scheduleNextAlarm();
    const snapshot = this.buildSnapshot();
    this.broadcast({ type: "room.state_updated", snapshot });
    return ok(snapshot);
  }

  override async alarm(): Promise<void> {
    const meta = this.getMeta();
    if (!meta || meta.room_status === "ENDED") return;

    const now = Date.now();
    let changed = false;

    if (meta.host_disconnect_deadline !== null && now >= meta.host_disconnect_deadline) {
      this.performRoomEnd("Host disconnect grace window elapsed");
      return;
    }

    const expiredPromoting = this.ctx.storage.sql
      .exec<StageMemberRow>(
        "SELECT * FROM stage_members WHERE promoting_expires_at IS NOT NULL AND promoting_expires_at <= ?",
        now,
      )
      .toArray();
    for (const m of expiredPromoting) {
      if (m.user_id !== meta.host_user_id) {
        this.removeStageSeatSync(m.user_id, now);
        changed = true;
      }
    }

    const expiredDisconnected = this.ctx.storage.sql
      .exec<StageMemberRow>(
        "SELECT * FROM stage_members WHERE disconnect_expires_at IS NOT NULL AND disconnect_expires_at <= ?",
        now,
      )
      .toArray();
    for (const m of expiredDisconnected) {
      if (m.user_id !== meta.host_user_id) {
        this.removeStageSeatSync(m.user_id, now);
        changed = true;
      }
    }

    const expiredInvites = this.ctx.storage.sql
      .exec<{ id: string }>(
        "SELECT id FROM guest_invitations WHERE status = 'PENDING' AND expires_at <= ?",
        now,
      )
      .toArray();
    if (expiredInvites.length > 0) {
      this.ctx.storage.sql.exec(
        "UPDATE guest_invitations SET status = 'EXPIRED' WHERE status = 'PENDING' AND expires_at <= ?",
        now,
      );
      changed = true;
    }

    if (changed) {
      this.bumpRevision(now);
      this.broadcast({ type: "room.state_updated", snapshot: this.buildSnapshot() });
    }
    await this.scheduleNextAlarm();
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const meta = this.getMeta();
    if (!meta) return new Response("Room not found", { status: 404 });
    if (meta.room_status === "ENDED") return new Response("Room ended", { status: 410 });

    const userId = url.searchParams.get("userId") ?? "";
    const displayName = url.searchParams.get("displayName") ?? userId;
    if (!userId) return new Response("Missing userId", { status: 400 });
    if (this.isBlocked(userId)) return new Response("Blocked", { status: 403 });

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const role = this.getEffectiveRole(userId, meta);
    const attachment: SocketAttachment = { userId, displayName, role };

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(attachment);

    await this.joinParticipant({ userId, displayName });
    const snapshot = this.buildSnapshot();
    const recentChat = this.getRecentChat(50);
    server.send(JSON.stringify({ type: "room.snapshot", snapshot, recentChat } satisfies WsServerEvent));

    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;

    const text = typeof rawMessage === "string" ? rawMessage : new TextDecoder().decode(rawMessage);
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      ws.send(JSON.stringify({ type: "error", code: "INVALID_JSON", message: "Malformed JSON message" } satisfies WsServerEvent));
      return;
    }

    const parsed = WsClientMessageSchema.safeParse(parsedJson);
    if (!parsed.success) {
      ws.send(JSON.stringify({ type: "error", code: "INVALID_PAYLOAD", message: "Invalid message schema" } satisfies WsServerEvent));
      return;
    }

    const msg = parsed.data;
    if (msg.type === "ping") {
      ws.send(JSON.stringify({ type: "pong", ts: Date.now() } satisfies WsServerEvent));
      return;
    }

    if (msg.type === "chat.send") {
      const res = await this.sendChatMessage({
        userId: att.userId,
        displayName: att.displayName,
        body: msg.body,
      });
      if (!res.ok) {
        // Chat errors remain strictly isolated from media sessions
        ws.send(JSON.stringify({ type: "chat.error", code: res.code, message: res.message } satisfies WsServerEvent));
      }
      return;
    }

    if (msg.type === "media.self_mute") {
      const meta = this.getMeta();
      if (!meta) return;
      const stage = this.ctx.storage.sql
        .exec<StageMemberRow>("SELECT * FROM stage_members WHERE user_id = ?", att.userId)
        .toArray()[0];
      if (!stage) return;
      const now = Date.now();
      this.ctx.storage.sql.exec(
        "UPDATE stage_members SET audio_muted = ?, video_muted = ?, updated_at = ? WHERE user_id = ?",
        (msg.audioMuted ?? stage.audio_muted === 1) ? 1 : 0,
        (msg.videoMuted ?? stage.video_muted === 1) ? 1 : 0,
        now,
        att.userId,
      );
      this.bumpRevision(now);
      this.broadcast({ type: "room.state_updated", snapshot: this.buildSnapshot() });
      return;
    }

    if (msg.type === "media.active_speaker") {
      const meta = this.getMeta();
      if (!meta) return;
      const role = this.getEffectiveRole(att.userId, meta);
      if (role !== "HOST" && role !== "CO_HOST") return;
      this.ctx.storage.sql.exec(
        "UPDATE room_meta SET active_speaker_user_id = ? WHERE id = 1",
        msg.activeSpeakerUserId,
      );
      this.bumpRevision(Date.now());
      this.broadcast({ type: "room.state_updated", snapshot: this.buildSnapshot() });
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) return;
    // Check if user has another live socket in this DO before marking disconnected
    const stillConnected = this.ctx.getWebSockets().some((other) => {
      if (other === ws) return false;
      const otherAtt = other.deserializeAttachment() as SocketAttachment | null;
      return otherAtt?.userId === att.userId;
    });
    if (!stillConnected) {
      await this.handleParticipantDisconnect({ userId: att.userId });
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }
}
