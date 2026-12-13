import type {
  ChatMessage,
  LiveRoomListing,
  MediaPublication,
  PublicUserProfile,
  RoomRole,
  RoomStateSnapshot,
  StageMember,
  UserNotificationItem,
} from "@tiktok-live/shared-types";

export interface PreviewViewportPreset {
  id: "default" | "iphone16pro" | "iphonese" | "galaxy" | "tablet";
  label: string;
  width: number;
  height: number;
  bezelRadius: number;
  notch: "island" | "classic" | "punch" | "none";
}

export const PREVIEW_VIEWPORTS: PreviewViewportPreset[] = [
  { id: "default", label: "Default (390×844)", width: 390, height: 844, bezelRadius: 42, notch: "island" },
  { id: "iphone16pro", label: "iPhone 16 Pro", width: 402, height: 874, bezelRadius: 46, notch: "island" },
  { id: "iphonese", label: "iPhone SE", width: 375, height: 667, bezelRadius: 24, notch: "classic" },
  { id: "galaxy", label: "Samsung Galaxy", width: 412, height: 915, bezelRadius: 34, notch: "punch" },
  { id: "tablet", label: "Tablet", width: 768, height: 1024, bezelRadius: 22, notch: "none" },
];

export const DEFAULT_DEMO_USER: PublicUserProfile = {
  user_id: "demo-user-linh",
  username: "linh_studio",
  display_name: "Linh Studio",
  avatar_url: null,
  bio: "Multi-guest live creator · Acoustic jams & creator Q&A",
  account_status: "ACTIVE",
  system_role: "USER",
  created_at: Date.now() - 86_400_000 * 14,
};

export const INITIAL_DEMO_ROOMS: LiveRoomListing[] = [
  {
    room_id: "demo-room-1",
    host_user_id: "demo-user-linh",
    host_username: "linh_studio",
    host_display_name: "Linh Studio",
    host_avatar_url: null,
    title: "Acoustic Late Night Session (1+4 Stage)",
    category: "music",
    cover_url: null,
    room_status: "LIVE",
    stage_capacity: 6,
    stage_count: 4,
    viewer_count: 148,
    audience_subscription_policy: "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO",
    created_at: Date.now() - 1000 * 60 * 18,
  },
  {
    room_id: "demo-room-2",
    host_user_id: "demo-host-minh",
    host_username: "minh_gaming",
    host_display_name: "Minh Pro",
    host_avatar_url: null,
    title: "Ranked Co-Op Squad & Stage Call-Ins",
    category: "gaming",
    cover_url: null,
    room_status: "LIVE",
    stage_capacity: 6,
    stage_count: 3,
    viewer_count: 84,
    audience_subscription_policy: "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO",
    created_at: Date.now() - 1000 * 60 * 11,
  },
  {
    room_id: "demo-room-3",
    host_user_id: "demo-host-hana",
    host_username: "hana_tech",
    host_display_name: "Hana Tech",
    host_avatar_url: null,
    title: "Mobile Creators Architecture AMA",
    category: "talk",
    cover_url: null,
    room_status: "LIVE",
    stage_capacity: 6,
    stage_count: 2,
    viewer_count: 62,
    audience_subscription_policy: "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO",
    created_at: Date.now() - 1000 * 60 * 25,
  },
  {
    room_id: "demo-room-4",
    host_user_id: "demo-host-kenji",
    host_username: "kenji_vibes",
    host_display_name: "Kenji Beats",
    host_avatar_url: null,
    title: "Chill Coffee Chat & Beatmaking",
    category: "chat",
    cover_url: null,
    room_status: "LIVE",
    stage_capacity: 4,
    stage_count: 2,
    viewer_count: 39,
    audience_subscription_policy: "ALL_STAGE_VIDEO",
    created_at: Date.now() - 1000 * 60 * 6,
  },
];

export function createInitialDemoNotifications(): UserNotificationItem[] {
  const now = Date.now();
  return [
    {
      id: "demo-notif-1",
      user_id: DEFAULT_DEMO_USER.user_id,
      kind: "STAGE_INVITATION",
      title: "Stage Invitation from Minh Pro",
      body: "Tap to join Ranked Co-Op Squad & publish to stage slot #2.",
      room_id: "demo-room-2",
      payload_json: JSON.stringify({ roomId: "demo-room-2", slot: 2 }),
      read_at: null,
      created_at: now - 1000 * 90,
    },
    {
      id: "demo-notif-2",
      user_id: DEFAULT_DEMO_USER.user_id,
      kind: "STAGE_APPROVED",
      title: "Stage Request Approved",
      body: "Hana Tech approved your speaker request in Mobile Creators Architecture AMA.",
      room_id: "demo-room-3",
      payload_json: JSON.stringify({ roomId: "demo-room-3" }),
      read_at: null,
      created_at: now - 1000 * 60 * 8,
    },
    {
      id: "demo-notif-3",
      user_id: DEFAULT_DEMO_USER.user_id,
      kind: "SYSTEM",
      title: "Web UI Preview Active",
      body: "You are inspecting LiveTikTok UI in Demo Mode (Mock Data). Native WebRTC runs in Expo Dev Builds.",
      room_id: null,
      payload_json: "{}",
      read_at: now - 1000 * 60 * 22,
      created_at: now - 1000 * 60 * 22,
    },
  ];
}

export function makeStageMember(input: {
  user_id: string;
  display_name: string;
  role: Extract<RoomRole, "HOST" | "CO_HOST" | "GUEST">;
  slot_index: number;
  audio_muted?: boolean;
  video_muted?: boolean;
}): StageMember {
  const now = Date.now();
  return {
    user_id: input.user_id,
    display_name: input.display_name,
    role: input.role,
    slot_index: input.slot_index,
    state: "ON_STAGE",
    pub_session_id: `demo-pub-${input.user_id}`,
    audio_muted: input.audio_muted ?? false,
    video_muted: input.video_muted ?? false,
    host_muted_audio: false,
    host_muted_video: false,
    connected: true,
    seat_epoch: 1,
    updated_at: now,
  };
}

export function buildDemoSnapshot(
  listing: LiveRoomListing,
  currentUser: PublicUserProfile,
  forcedRole?: RoomRole,
): RoomStateSnapshot {
  const now = Date.now();
  const effectiveRole: RoomRole =
    forcedRole ?? (listing.host_user_id === currentUser.user_id ? "HOST" : "VIEWER");

  const hostMember = makeStageMember({
    user_id: listing.host_user_id,
    display_name: listing.host_display_name,
    role: "HOST",
    slot_index: 1,
  });

  const baseGuests: StageMember[] = [
    makeStageMember({ user_id: "demo-guest-1", display_name: "An Nguyen", role: "CO_HOST", slot_index: 2 }),
    makeStageMember({ user_id: "demo-guest-2", display_name: "Vy Tran", role: "GUEST", slot_index: 3, audio_muted: true }),
    makeStageMember({ user_id: "demo-guest-3", display_name: "Nam Lee", role: "GUEST", slot_index: 4, video_muted: true }),
  ];

  const stageMembers: StageMember[] = [
    hostMember,
    ...baseGuests.slice(0, Math.max(0, listing.stage_count - 1)),
  ];

  if (
    (effectiveRole === "GUEST" || effectiveRole === "CO_HOST") &&
    !stageMembers.some((m) => m.user_id === currentUser.user_id)
  ) {
    stageMembers.push(
      makeStageMember({
        user_id: currentUser.user_id,
        display_name: currentUser.display_name,
        role: effectiveRole,
        slot_index: stageMembers.length + 1,
      }),
    );
  }

  const publications: MediaPublication[] = stageMembers.flatMap((m, idx) => {
    const pubId = m.pub_session_id ?? `demo-pub-${m.user_id}`;
    const audioPub: MediaPublication = {
      id: `pub-a-${m.user_id}`,
      user_id: m.user_id,
      pub_session_id: pubId,
      track_name: `${m.user_id}-audio`,
      kind: "audio",
      mid: String(idx * 2),
      status: "active",
      rids: [],
      updated_at: now,
    };
    if (m.video_muted) return [audioPub];
    const videoPub: MediaPublication = {
      id: `pub-v-${m.user_id}`,
      user_id: m.user_id,
      pub_session_id: pubId,
      track_name: `${m.user_id}-video`,
      kind: "video",
      mid: String(idx * 2 + 1),
      status: "active",
      rids: ["h", "l"],
      updated_at: now,
    };
    return [audioPub, videoPub];
  });

  return {
    room_id: listing.room_id,
    host_user_id: listing.host_user_id,
    title: listing.title,
    room_status: listing.room_status,
    stage_capacity: listing.stage_capacity,
    audience_subscription_policy: listing.audience_subscription_policy,
    active_speaker_user_id: listing.host_user_id,
    viewer_count: listing.viewer_count,
    room_revision: 12,
    participants: [
      ...stageMembers.map((m) => ({
        user_id: m.user_id,
        display_name: m.display_name,
        role: m.role as RoomRole,
        joined_at: now - 1000 * 60 * 10,
        connected: m.connected,
      })),
      ...(stageMembers.some((m) => m.user_id === currentUser.user_id)
        ? []
        : [
            {
              user_id: currentUser.user_id,
              display_name: currentUser.display_name,
              role: effectiveRole,
              joined_at: now - 1000 * 45,
              connected: true,
            },
          ]),
    ],
    stage_members: stageMembers,
    pending_guest_requests: [
      {
        id: "demo-req-1",
        room_id: listing.room_id,
        user_id: "demo-viewer-trang",
        display_name: "Trang Singer",
        status: "PENDING",
        created_at: now - 1000 * 40,
        reviewed_at: null,
        reviewed_by: null,
      },
      {
        id: "demo-req-2",
        room_id: listing.room_id,
        user_id: "demo-viewer-khai",
        display_name: "Khai Beatbox",
        status: "PENDING",
        created_at: now - 1000 * 15,
        reviewed_at: null,
        reviewed_by: null,
      },
    ],
    invitations: [],
    media_publications: publications,
    audience_presence: [],
    moderator_permissions: [],
    created_at: listing.created_at,
    ended_at: null,
  };
}

export function createInitialDemoChat(listing: LiveRoomListing): ChatMessage[] {
  const now = Date.now();
  return [
    {
      id: "demo-chat-1",
      room_id: listing.room_id,
      user_id: listing.host_user_id,
      display_name: listing.host_display_name,
      role: "HOST",
      body: `Welcome to "${listing.title}"! Tap Stage to join the conversation.`,
      status: "VISIBLE",
      deleted_by: null,
      created_at: now - 1000 * 180,
    },
    {
      id: "demo-chat-2",
      room_id: listing.room_id,
      user_id: "demo-guest-1",
      display_name: "An Nguyen",
      role: "CO_HOST",
      body: "Audio sounds crisp tonight! Reviewing two stage requests next.",
      status: "VISIBLE",
      deleted_by: null,
      created_at: now - 1000 * 95,
    },
    {
      id: "demo-chat-3",
      room_id: listing.room_id,
      user_id: "demo-viewer-trang",
      display_name: "Trang Singer",
      role: "VIEWER",
      body: "Just requested stage access — excited to sing a duet!",
      status: "VISIBLE",
      deleted_by: null,
      created_at: now - 1000 * 30,
    },
  ];
}
