import type {
  AudienceSubscriptionPolicy,
  LiveRoomListing,
  PublicUserProfile,
  RoomCategory,
  RoomRole,
  RoomStatus,
  UserNotificationItem,
} from "@tiktok-live/shared-types";

export interface UserAuthRecord {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  system_role: "USER" | "ADMIN";
  account_status: "ACTIVE" | "SUSPENDED" | "BANNED";
  created_at: number;
  display_name: string;
  avatar_url: string | null;
  bio: string;
}

export async function ensureShadowUser(
  db: D1Database,
  input: { userId: string; displayName: string; systemRole?: "USER" | "ADMIN" },
): Promise<void> {
  const now = Date.now();
  const safeUsername = `${input.userId.toLowerCase().replace(/[^a-z0-9_.-]/g, "_")}_${now.toString(36).slice(-4)}`;
  const email = `${input.userId}@dev.livetiktok.local`;
  await db.batch([
    db
      .prepare(
        `INSERT INTO users (id, username, email, password_hash, system_role, account_status, created_at, updated_at)
         VALUES (?, ?, ?, 'dev_token_only', ?, 'ACTIVE', ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           system_role = CASE WHEN excluded.system_role = 'ADMIN' THEN 'ADMIN' ELSE users.system_role END,
           updated_at = excluded.updated_at`,
      )
      .bind(input.userId, safeUsername, email, input.systemRole ?? "USER", now, now),
    db
      .prepare(
        `INSERT INTO user_profiles (user_id, display_name, bio, updated_at)
         VALUES (?, ?, '', ?)
         ON CONFLICT(user_id) DO UPDATE SET display_name = excluded.display_name, updated_at = excluded.updated_at`,
      )
      .bind(input.userId, input.displayName, now),
  ]);
}

export async function createRegisteredUser(
  db: D1Database,
  input: {
    userId: string;
    username: string;
    email: string;
    passwordHash: string;
    displayName: string;
    systemRole?: "USER" | "ADMIN";
  },
): Promise<void> {
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        `INSERT INTO users (id, username, email, password_hash, system_role, account_status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
      )
      .bind(
        input.userId,
        input.username.toLowerCase(),
        input.email.toLowerCase(),
        input.passwordHash,
        input.systemRole ?? "USER",
        now,
        now,
      ),
    db
      .prepare(
        `INSERT INTO user_profiles (user_id, display_name, avatar_url, bio, updated_at)
         VALUES (?, ?, NULL, '', ?)`,
      )
      .bind(input.userId, input.displayName, now),
  ]);
}

export async function findUserByIdentifier(
  db: D1Database,
  identifier: string,
): Promise<UserAuthRecord | null> {
  const normalized = identifier.trim().toLowerCase();
  return db
    .prepare(
      `SELECT u.id, u.username, u.email, u.password_hash, u.system_role, u.account_status, u.created_at,
              p.display_name, p.avatar_url, p.bio
       FROM users u
       JOIN user_profiles p ON p.user_id = u.id
       WHERE (u.email = ? OR u.username = ?) AND u.deleted_at IS NULL`,
    )
    .bind(normalized, normalized)
    .first<UserAuthRecord>();
}

export async function getUserProfile(
  db: D1Database,
  userId: string,
): Promise<PublicUserProfile | null> {
  const row = await db
    .prepare(
      `SELECT u.id AS user_id, u.username, p.display_name, p.avatar_url, p.bio,
              u.account_status, u.system_role, u.created_at
       FROM users u
       JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = ? AND u.deleted_at IS NULL`,
    )
    .bind(userId)
    .first<PublicUserProfile>();
  return row ?? null;
}

export async function updateUserProfile(
  db: D1Database,
  input: {
    userId: string;
    displayName?: string;
    avatarUrl?: string | null;
    bio?: string;
  },
): Promise<PublicUserProfile | null> {
  const existing = await getUserProfile(db, input.userId);
  if (!existing) return null;
  const now = Date.now();
  await db
    .prepare(
      `UPDATE user_profiles
       SET display_name = ?, avatar_url = ?, bio = ?, updated_at = ?
       WHERE user_id = ?`,
    )
    .bind(
      input.displayName ?? existing.display_name,
      input.avatarUrl !== undefined ? input.avatarUrl : existing.avatar_url,
      input.bio !== undefined ? input.bio : existing.bio,
      now,
      input.userId,
    )
    .run();
  return getUserProfile(db, input.userId);
}

export async function createRefreshSession(
  db: D1Database,
  input: {
    sessionId: string;
    userId: string;
    refreshTokenHash: string;
    userAgent: string | null;
    ttlSeconds: number;
  },
): Promise<void> {
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO user_sessions (id, user_id, refresh_token_hash, user_agent, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      input.sessionId,
      input.userId,
      input.refreshTokenHash,
      input.userAgent,
      now + input.ttlSeconds * 1000,
      now,
    )
    .run();
}

export async function rotateRefreshSession(
  db: D1Database,
  input: {
    oldTokenHash: string;
    newSessionId: string;
    newTokenHash: string;
    userAgent: string | null;
    ttlSeconds: number;
  },
): Promise<{ userId: string } | null> {
  const now = Date.now();
  const row = await db
    .prepare(
      `SELECT id, user_id, expires_at, revoked_at FROM user_sessions WHERE refresh_token_hash = ?`,
    )
    .bind(input.oldTokenHash)
    .first<{ id: string; user_id: string; expires_at: number; revoked_at: number | null }>();
  if (!row || row.revoked_at !== null || row.expires_at <= now) {
    return null;
  }

  await db.batch([
    db.prepare("UPDATE user_sessions SET revoked_at = ? WHERE id = ?").bind(now, row.id),
    db
      .prepare(
        `INSERT INTO user_sessions (id, user_id, refresh_token_hash, user_agent, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        input.newSessionId,
        row.user_id,
        input.newTokenHash,
        input.userAgent,
        now + input.ttlSeconds * 1000,
        now,
      ),
  ]);
  return { userId: row.user_id };
}

export async function revokeRefreshSession(db: D1Database, tokenHash: string): Promise<void> {
  await db
    .prepare("UPDATE user_sessions SET revoked_at = ? WHERE refresh_token_hash = ? AND revoked_at IS NULL")
    .bind(Date.now(), tokenHash)
    .run();
}

export async function insertLiveRoomRecord(
  db: D1Database,
  input: {
    roomId: string;
    hostUserId: string;
    title: string;
    category: RoomCategory;
    coverUrl?: string | null;
    roomStatus: RoomStatus;
    stageCapacity: number;
    audienceSubscriptionPolicy: AudienceSubscriptionPolicy;
    createdAt: number;
  },
): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO live_rooms (
           room_id, host_user_id, title, category, cover_url, room_status, stage_capacity,
           stage_count, viewer_count, audience_subscription_policy, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`,
      )
      .bind(
        input.roomId,
        input.hostUserId,
        input.title,
        input.category,
        input.coverUrl ?? null,
        input.roomStatus,
        input.stageCapacity,
        input.audienceSubscriptionPolicy,
        input.createdAt,
      ),
    db
      .prepare(
        `INSERT INTO live_room_participants (room_id, user_id, role, joined_at)
         VALUES (?, ?, 'HOST', ?) ON CONFLICT(room_id, user_id) DO NOTHING`,
      )
      .bind(input.roomId, input.hostUserId, input.createdAt),
    db
      .prepare(
        `INSERT INTO live_room_events (id, room_id, actor_user_id, event_type, payload_json, created_at)
         VALUES (?, ?, ?, 'ROOM_CREATED', ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.roomId,
        input.hostUserId,
        JSON.stringify({ title: input.title, category: input.category }),
        input.createdAt,
      ),
  ]);
}

export async function syncLiveRoomMetrics(
  db: D1Database,
  input: {
    roomId: string;
    roomStatus: RoomStatus;
    stageCount: number;
    viewerCount: number;
    endedAt: number | null;
  },
): Promise<void> {
  await db
    .prepare(
      `UPDATE live_rooms
       SET room_status = ?, stage_count = ?, viewer_count = ?, ended_at = COALESCE(?, ended_at)
       WHERE room_id = ?`,
    )
    .bind(input.roomStatus, input.stageCount, input.viewerCount, input.endedAt, input.roomId)
    .run();
}

export async function recordRoomParticipantJoin(
  db: D1Database,
  input: { roomId: string; userId: string; role: RoomRole },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO live_room_participants (room_id, user_id, role, joined_at, left_at)
       VALUES (?, ?, ?, ?, NULL)
       ON CONFLICT(room_id, user_id) DO UPDATE SET role = excluded.role, left_at = NULL`,
    )
    .bind(input.roomId, input.userId, input.role, Date.now())
    .run();
}

export async function recordRoomEvent(
  db: D1Database,
  input: { roomId: string; actorUserId: string | null; eventType: string; payload?: unknown },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO live_room_events (id, room_id, actor_user_id, event_type, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      input.roomId,
      input.actorUserId,
      input.eventType,
      JSON.stringify(input.payload ?? {}),
      Date.now(),
    )
    .run();
}

export async function recordModerationAction(
  db: D1Database,
  input: {
    roomId: string | null;
    actorUserId: string;
    targetUserId: string;
    actionType: string;
    reason?: string;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO moderation_actions (id, room_id, actor_user_id, target_user_id, action_type, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      input.roomId,
      input.actorUserId,
      input.targetUserId,
      input.actionType,
      input.reason ?? null,
      Date.now(),
    )
    .run();
}

export async function recordUserBlock(
  db: D1Database,
  input: { roomId: string; blockedUserId: string; blockedBy: string; reason?: string },
): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO user_blocks (room_id, blocked_user_id, blocked_by, reason, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(room_id, blocked_user_id) DO UPDATE SET blocked_by = excluded.blocked_by, reason = excluded.reason`,
      )
      .bind(input.roomId, input.blockedUserId, input.blockedBy, input.reason ?? null, Date.now()),
    db
      .prepare(
        `INSERT INTO moderation_actions (id, room_id, actor_user_id, target_user_id, action_type, reason, created_at)
         VALUES (?, ?, ?, ?, 'BLOCK_USER', ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.roomId,
        input.blockedBy,
        input.blockedUserId,
        input.reason ?? null,
        Date.now(),
      ),
  ]);
}

export async function createNotification(
  db: D1Database,
  input: {
    userId: string;
    roomId?: string | null;
    kind: UserNotificationItem["kind"];
    title: string;
    body: string;
    payload?: unknown;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO notifications (id, user_id, room_id, kind, title, body, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      input.userId,
      input.roomId ?? null,
      input.kind,
      input.title,
      input.body,
      JSON.stringify(input.payload ?? {}),
      Date.now(),
    )
    .run();
}

export async function listLiveRoomsFromD1(
  db: D1Database,
  input: { q?: string; category?: string; limit: number; offset: number },
): Promise<LiveRoomListing[]> {
  const conditions = ["r.room_status IN ('LIVE', 'HOST_RECONNECTING')"];
  const params: unknown[] = [];
  if (input.category && input.category !== "all") {
    conditions.push("r.category = ?");
    params.push(input.category);
  }
  if (input.q) {
    conditions.push("(LOWER(r.title) LIKE ? OR LOWER(p.display_name) LIKE ? OR LOWER(u.username) LIKE ?)");
    const like = `%${input.q.toLowerCase()}%`;
    params.push(like, like, like);
  }
  params.push(input.limit, input.offset);

  const sql = `
    SELECT r.room_id, r.host_user_id, p.display_name AS host_display_name, u.username AS host_username,
           p.avatar_url AS host_avatar_url, r.title, r.category, r.cover_url, r.room_status,
           r.stage_capacity, r.stage_count, r.viewer_count, r.audience_subscription_policy, r.created_at
    FROM live_rooms r
    JOIN users u ON u.id = r.host_user_id
    JOIN user_profiles p ON p.user_id = r.host_user_id
    WHERE ${conditions.join(" AND ")}
    ORDER BY r.viewer_count DESC, r.created_at DESC
    LIMIT ? OFFSET ?
  `;
  const res = await db.prepare(sql).bind(...params).all<LiveRoomListing>();
  return res.results;
}

export async function countActiveRooms(db: D1Database): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS cnt FROM live_rooms WHERE room_status IN ('INITIALIZING', 'LIVE', 'HOST_RECONNECTING')")
    .first<{ cnt: number }>();
  return row?.cnt ?? 0;
}

export async function writeAuditLog(
  db: D1Database,
  input: { actorUserId: string; action: string; targetType: string; targetId: string; metadata?: unknown },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      input.actorUserId,
      input.action,
      input.targetType,
      input.targetId,
      JSON.stringify(input.metadata ?? {}),
      Date.now(),
    )
    .run();
}
