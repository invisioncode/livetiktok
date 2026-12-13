-- LiveTikTok Platform — Initial D1 Normalized Schema (14 Core Tables)
-- Note: Active WebRTC SDP/ICE/negotiation state is NEVER stored in D1.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  system_role TEXT NOT NULL DEFAULT 'USER' CHECK (system_role IN ('USER', 'ADMIN')),
  account_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (account_status IN ('ACTIVE', 'SUSPENDED', 'BANNED')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions(user_id);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  bio TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS live_rooms (
  room_id TEXT PRIMARY KEY,
  host_user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'chat',
  cover_url TEXT,
  room_status TEXT NOT NULL CHECK (room_status IN ('CREATED', 'INITIALIZING', 'LIVE', 'HOST_RECONNECTING', 'ENDED')),
  stage_capacity INTEGER NOT NULL DEFAULT 6,
  stage_count INTEGER NOT NULL DEFAULT 0,
  viewer_count INTEGER NOT NULL DEFAULT 0,
  audience_subscription_policy TEXT NOT NULL DEFAULT 'HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO',
  created_at INTEGER NOT NULL,
  ended_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_live_rooms_status_viewers ON live_rooms(room_status, viewer_count DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_live_rooms_category_status ON live_rooms(category, room_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_live_rooms_host ON live_rooms(host_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS live_room_participants (
  room_id TEXT NOT NULL REFERENCES live_rooms(room_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('HOST', 'CO_HOST', 'GUEST', 'VIEWER', 'MODERATOR')),
  joined_at INTEGER NOT NULL,
  left_at INTEGER,
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_lrp_user ON live_room_participants(user_id, joined_at DESC);

CREATE TABLE IF NOT EXISTS live_room_events (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES live_rooms(room_id) ON DELETE CASCADE,
  actor_user_id TEXT,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lre_room_time ON live_room_events(room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS guest_invitations (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES live_rooms(room_id) ON DELETE CASCADE,
  inviter_user_id TEXT NOT NULL,
  invitee_user_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED')),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  responded_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_gi_invitee_time ON guest_invitations(invitee_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS guest_join_requests (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES live_rooms(room_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  reviewed_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_gjr_room_status ON guest_join_requests(room_id, status, created_at ASC);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES live_rooms(room_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'VISIBLE' CHECK (status IN ('VISIBLE', 'DELETED')),
  deleted_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_room_time ON chat_messages(room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS moderation_actions (
  id TEXT PRIMARY KEY,
  room_id TEXT,
  actor_user_id TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  reason TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mod_actions_room_time ON moderation_actions(room_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_blocks (
  room_id TEXT NOT NULL,
  blocked_user_id TEXT NOT NULL,
  blocked_by TEXT NOT NULL,
  reason TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, blocked_user_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('STAGE_INVITATION', 'STAGE_APPROVED', 'MODERATION', 'SYSTEM')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  read_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_time ON notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_user_id TEXT NOT NULL REFERENCES users(id),
  target_user_id TEXT,
  room_id TEXT,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED', 'DISMISSED')),
  reviewed_by TEXT,
  resolution_note TEXT,
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_reports_status_time ON reports(status, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_time ON audit_logs(created_at DESC);
