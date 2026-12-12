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
  | { type: "error"; code: string; message: string };
