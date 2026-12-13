import { z } from "zod";

export const RoomRoleSchema = z.enum(["HOST", "CO_HOST", "GUEST", "VIEWER", "MODERATOR"]);
export type RoomRole = z.infer<typeof RoomRoleSchema>;

export const RoomStatusSchema = z.enum([
  "CREATED",
  "INITIALIZING",
  "LIVE",
  "HOST_RECONNECTING",
  "ENDED",
]);
export type RoomStatus = z.infer<typeof RoomStatusSchema>;

export const AudienceSubscriptionPolicySchema = z.enum([
  "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO",
  "ALL_STAGE_VIDEO",
  "AUDIO_ONLY",
]);
export type AudienceSubscriptionPolicy = z.infer<typeof AudienceSubscriptionPolicySchema>;

export const StageMemberStateSchema = z.enum(["PROMOTING", "ON_STAGE", "DEMOTING"]);
export type StageMemberState = z.infer<typeof StageMemberStateSchema>;

export const MediaKindSchema = z.enum(["audio", "video"]);
export type MediaKind = z.infer<typeof MediaKindSchema>;

export interface RoomParticipant {
  user_id: string;
  display_name: string;
  role: RoomRole;
  connected: boolean;
  joined_at: number;
}

export interface StageMember {
  user_id: string;
  display_name: string;
  role: Extract<RoomRole, "HOST" | "CO_HOST" | "GUEST">;
  state: StageMemberState;
  slot_index: number;
  pub_session_id: string | null;
  audio_muted: boolean;
  video_muted: boolean;
  host_muted_audio: boolean;
  host_muted_video: boolean;
  connected: boolean;
  seat_epoch: number;
  updated_at: number;
}

export interface GuestJoinRequest {
  id: string;
  room_id: string;
  user_id: string;
  display_name: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  created_at: number;
  reviewed_at: number | null;
  reviewed_by: string | null;
}

export interface GuestInvitation {
  id: string;
  room_id: string;
  inviter_user_id: string;
  invitee_user_id: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "EXPIRED";
  expires_at: number;
  created_at: number;
  responded_at: number | null;
}

export interface MediaPublication {
  id: string;
  user_id: string;
  pub_session_id: string;
  track_name: string;
  kind: MediaKind;
  mid: string;
  status: "active" | "inactive";
  rids: string[];
  updated_at: number;
}

export interface AudiencePresence {
  user_id: string;
  display_name: string;
  connected: boolean;
  last_seen_at: number;
}

export interface ModeratorPermission {
  user_id: string;
  can_delete_chat: boolean;
  can_mute_guest: boolean;
  can_kick_viewer: boolean;
  granted_by: string;
  granted_at: number;
}

export interface ChatMessage {
  id: string;
  room_id: string;
  user_id: string;
  display_name: string;
  role: RoomRole;
  body: string;
  status: "VISIBLE" | "DELETED";
  deleted_by: string | null;
  created_at: number;
}

export interface RoomStateSnapshot {
  room_id: string;
  host_user_id: string;
  title: string;
  room_status: RoomStatus;
  participants: RoomParticipant[];
  stage_members: StageMember[];
  stage_capacity: number;
  pending_guest_requests: GuestJoinRequest[];
  invitations: GuestInvitation[];
  media_publications: MediaPublication[];
  audience_presence: AudiencePresence[];
  moderator_permissions: ModeratorPermission[];
  audience_subscription_policy: AudienceSubscriptionPolicy;
  active_speaker_user_id: string | null;
  viewer_count: number;
  room_revision: number;
  created_at: number;
  ended_at: number | null;
}

export interface RoomTokenClaims {
  sub: string;
  displayName: string;
  roomId: string;
  role: RoomRole;
  roomRevision: number;
  typ: "room";
  iat: number;
  exp: number;
}

export interface UserTokenClaims {
  sub: string;
  displayName: string;
  systemRole: "USER" | "ADMIN";
  typ: "access";
  iat: number;
  exp: number;
}

export interface SfuTrackSpec {
  location: "local" | "remote";
  trackName: string;
  mid?: string;
  sessionId?: string;
  simulcast?: {
    preferredRid: string;
    priorityOrdering?: "none" | "asciibetical";
    ridNotAvailable?: "none" | "asciibetical";
  };
}

export interface SfuTrackResult {
  location?: "local" | "remote";
  sessionId?: string;
  trackName?: string;
  mid?: string;
  errorCode?: string;
  errorDescription?: string;
}

export interface SfuNegotiationResponse {
  requiresImmediateRenegotiation: boolean;
  sessionDescription?: {
    type: "offer" | "answer";
    sdp: string;
  };
  tracks: SfuTrackResult[];
  errorCode?: string;
  errorDescription?: string;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export const CreateRoomBodySchema = z.object({
  title: z.string().trim().min(1).max(120),
  category: z.enum(["chat", "music", "gaming", "talk", "creative", "other"]).default("chat"),
  coverUrl: z.string().trim().max(300).optional(),
  stageCapacity: z.number().int().min(1).max(12).default(6),
  audienceSubscriptionPolicy: AudienceSubscriptionPolicySchema.default(
    "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO",
  ),
});

export const DevTokenBodySchema = z.object({
  userId: z.string().trim().min(1).max(64),
  displayName: z.string().trim().min(1).max(64),
  systemRole: z.enum(["USER", "ADMIN"]).default("USER"),
});

export const InviteGuestBodySchema = z.object({
  inviteeUserId: z.string().trim().min(1).max(64),
  ttlSeconds: z.number().int().min(15).max(300).default(90),
});

export const RespondInvitationBodySchema = z.object({
  nonce: z.string().min(8).max(256),
  accept: z.boolean(),
});

export const ReviewJoinRequestBodySchema = z.object({
  approve: z.boolean(),
});

export const RemoveGuestBodySchema = z.object({
  targetUserId: z.string().trim().min(1).max(64),
  reason: z.string().trim().max(200).optional(),
});

export const MuteGuestBodySchema = z.object({
  targetUserId: z.string().trim().min(1).max(64),
  audioMuted: z.boolean().optional(),
  videoMuted: z.boolean().optional(),
});

export const PublishTracksBodySchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
  offerSdp: z.string().min(10),
  tracks: z
    .array(
      z.object({
        trackName: z.string().trim().min(1).max(128),
        mid: z.string().trim().min(1).max(32),
        kind: MediaKindSchema,
        rids: z.array(z.string().trim().min(1).max(16)).max(4).default([]),
      }),
    )
    .min(1)
    .max(64),
});

export const SubscribeTracksBodySchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
  preferredRid: z.string().trim().min(1).max(16).optional(),
});

export const RenegotiateBodySchema = z.object({
  answerSdp: z.string().min(10),
});

export const UpdateTracksBodySchema = z.object({
  tracks: z
    .array(
      z.object({
        mid: z.string().trim().min(1).max(32),
        preferredRid: z.string().trim().min(1).max(16).optional(),
      }),
    )
    .min(1)
    .max(64),
});

export const SendChatBodySchema = z.object({
  body: z.string().trim().min(1).max(500),
});

export const WsClientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ping") }),
  z.object({ type: z.literal("chat.send"), body: z.string().trim().min(1).max(500) }),
  z.object({
    type: z.literal("media.self_mute"),
    audioMuted: z.boolean().optional(),
    videoMuted: z.boolean().optional(),
  }),
  z.object({ type: z.literal("media.active_speaker"), activeSpeakerUserId: z.string().nullable() }),
]);
export type WsClientMessage = z.infer<typeof WsClientMessageSchema>;

export type WsServerEvent =
  | { type: "pong"; ts: number }
  | { type: "room.snapshot"; snapshot: RoomStateSnapshot; recentChat: ChatMessage[] }
  | { type: "room.state_updated"; snapshot: RoomStateSnapshot }
  | { type: "room.ended"; roomId: string; reason: string }
  | { type: "stage.invitation"; invitation: GuestInvitation; nonce: string }
  | { type: "stage.removed"; targetUserId: string; reason?: string }
  | {
      type: "stage.media_control";
      targetUserId: string;
      hostMutedAudio: boolean;
      hostMutedVideo: boolean;
    }
  | { type: "chat.message"; message: ChatMessage }
  | { type: "chat.deleted"; messageId: string; deletedBy: string }
  | { type: "chat.error"; code: string; message: string }
  | { type: "user.blocked"; userId: string; reason?: string }
  | { type: "error"; code: string; message: string };

export interface SubscribedTrackMapping {
  publisherUserId: string;
  publisherSessionId: string;
  trackName: string;
  mid: string;
  kind: MediaKind;
  preferredRid?: string;
}

export interface SubscribeDeltaSummary {
  added: number;
  removed: number;
  updated: number;
}

export interface SubscribeSyncResponse {
  authorizedTracks: Array<{
    publisherUserId: string;
    publisherSessionId: string;
    trackName: string;
    kind: MediaKind;
    simulcast?: {
      preferredRid: string;
      priorityOrdering: "asciibetical";
      ridNotAvailable: "asciibetical";
    };
  }>;
  subscribedTracks: SubscribedTrackMapping[];
  delta: SubscribeDeltaSummary;
  sfu: SfuNegotiationResponse | null;
}

export const ClosePublishedTracksBodySchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
  mids: z.array(z.string().trim().min(1).max(32)).min(1).max(64),
});

export type RoomCategory = "chat" | "music" | "gaming" | "talk" | "creative" | "other";
export const RoomCategorySchema = z.enum(["chat", "music", "gaming", "talk", "creative", "other"]);

export interface LiveRoomListing {
  room_id: string;
  host_user_id: string;
  host_display_name: string;
  host_username: string;
  host_avatar_url: string | null;
  title: string;
  category: RoomCategory;
  cover_url: string | null;
  room_status: RoomStatus;
  stage_capacity: number;
  stage_count: number;
  viewer_count: number;
  audience_subscription_policy: AudienceSubscriptionPolicy;
  created_at: number;
}

export interface PublicUserProfile {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  account_status: "ACTIVE" | "SUSPENDED" | "BANNED";
  system_role: "USER" | "ADMIN";
  created_at: number;
}

export interface UserNotificationItem {
  id: string;
  user_id: string;
  room_id: string | null;
  kind: "STAGE_INVITATION" | "STAGE_APPROVED" | "MODERATION" | "SYSTEM";
  title: string;
  body: string;
  payload_json: string;
  read_at: number | null;
  created_at: number;
}

export const RegisterBodySchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9_.-]+$/, "Username may only contain letters, numbers, _, ., -"),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(1).max(64),
});

export const LoginBodySchema = z.object({
  identifier: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(128),
});

export const RefreshBodySchema = z.object({
  refreshToken: z.string().min(16).max(512),
});

export const UpdateProfileBodySchema = z.object({
  displayName: z.string().trim().min(1).max(64).optional(),
  bio: z.string().trim().max(300).optional(),
  avatarUrl: z.string().trim().max(300).nullable().optional(),
});

export const AssignRoleBodySchema = z.object({
  targetUserId: z.string().trim().min(1).max(64),
  role: z.enum(["CO_HOST", "MODERATOR", "VIEWER", "GUEST"]),
});

export const BlockUserBodySchema = z.object({
  targetUserId: z.string().trim().min(1).max(64),
  reason: z.string().trim().max(200).optional(),
});

export const CreateReportBodySchema = z.object({
  roomId: z.string().trim().max(128).optional(),
  targetUserId: z.string().trim().max(64).optional(),
  reason: z.string().trim().min(2).max(120),
  details: z.string().trim().max(1000).default(""),
});

export const UpdateUserStatusBodySchema = z.object({
  accountStatus: z.enum(["ACTIVE", "SUSPENDED", "BANNED"]),
  reason: z.string().trim().max(300).optional(),
});

export const ReviewReportBodySchema = z.object({
  status: z.enum(["RESOLVED", "DISMISSED"]),
  resolutionNote: z.string().trim().max(500).default(""),
});

export const UpdateGuardrailsBodySchema = z.object({
  admissionDisabled: z.boolean().optional(),
  maxActiveRooms: z.number().int().min(1).max(1000).optional(),
  maxViewersPerRoom: z.number().int().min(1).max(10000).optional(),
  maxStageCapacity: z.number().int().min(1).max(12).optional(),
  budgetWarningGb: z.number().min(10).max(100000).optional(),
  budgetHardCapGb: z.number().min(10).max(100000).optional(),
});

export const AdminBootstrapBodySchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[a-zA-Z0-9_.-]+$/, "Username may only contain letters, numbers, _, ., -"),
  email: z.string().trim().email().max(120),
  password: z.string().min(12).max(128),
  displayName: z.string().trim().min(1).max(64),
});

export type AppDeploymentEnvironment = "development" | "staging" | "production";

export interface ApiUrlValidationResult {
  valid: boolean;
  normalizedUrl: string;
  error: string | null;
}

export function validatePublicApiBaseUrl(
  rawUrl: string | undefined,
  envMode: AppDeploymentEnvironment,
): ApiUrlValidationResult {
  const trimmed = (rawUrl ?? "").trim().replace(/\/+$/, "");
  if (!trimmed) {
    if (envMode === "development") {
      return { valid: true, normalizedUrl: "http://localhost:8787", error: null };
    }
    return {
      valid: false,
      normalizedUrl: "",
      error: `Missing API base URL for ${envMode} build. Configure EXPO_PUBLIC_API_BASE_URL / VITE_API_BASE_URL.`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalizedUrl: trimmed, error: `Invalid API URL: "${trimmed}"` };
  }

  const host = parsed.hostname.toLowerCase();
  const isLocalHost = host === "localhost" || host === "127.0.0.1" || host === "10.0.2.2";
  const isPlaceholder = host.endsWith(".example") || host.includes("replace-with");

  if (envMode !== "development") {
    if (isLocalHost) {
      return {
        valid: false,
        normalizedUrl: trimmed,
        error: `Localhost API URL ("${trimmed}") is forbidden in ${envMode} builds.`,
      };
    }
    if (parsed.protocol !== "https:") {
      return {
        valid: false,
        normalizedUrl: trimmed,
        error: `${envMode} API URL must use HTTPS ("${trimmed}").`,
      };
    }
  } else if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { valid: false, normalizedUrl: trimmed, error: "API URL must use http:// or https://" };
  }

  if (isPlaceholder) {
    return {
      valid: false,
      normalizedUrl: trimmed,
      error: `Placeholder hostname detected in API URL ("${trimmed}").`,
    };
  }

  return { valid: true, normalizedUrl: trimmed, error: null };
}
