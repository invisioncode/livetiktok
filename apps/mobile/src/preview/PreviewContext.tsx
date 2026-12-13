import type {
  AudienceSubscriptionPolicy,
  ChatMessage,
  LiveRoomListing,
  PublicUserProfile,
  RoomCategory,
  RoomRole,
  RoomStateSnapshot,
  UserNotificationItem,
} from "@tiktok-live/shared-types";
import { createContext, useContext, useState, type ReactNode } from "react";
import { getInitialMobileApiConfig, isInitialDemoModeEnabled } from "../config/env";
import {
  DEFAULT_DEMO_USER,
  INITIAL_DEMO_ROOMS,
  PREVIEW_VIEWPORTS,
  buildDemoSnapshot,
  createInitialDemoChat,
  createInitialDemoNotifications,
  makeStageMember,
  type PreviewViewportPreset,
} from "./demo-data";

export interface PreviewContextValue {
  previewAllowed: boolean;
  demoMode: boolean;
  setDemoMode: (enabled: boolean) => void;
  demoUser: PublicUserProfile;
  demoSignedOut: boolean;
  setDemoSignedOut: (signedOut: boolean) => void;
  updateDemoUser: (patch: { displayName?: string; bio?: string; username?: string }) => PublicUserProfile;
  viewport: PreviewViewportPreset;
  setViewportId: (id: PreviewViewportPreset["id"]) => void;
  fitToScreen: boolean;
  setFitToScreen: (fit: boolean) => void;
  demoRooms: LiveRoomListing[];
  demoNotifications: UserNotificationItem[];
  markDemoNotificationRead: (id: string) => void;
  createDemoRoom: (input: {
    title: string;
    category: RoomCategory;
    stageCapacity: number;
    audienceSubscriptionPolicy: AudienceSubscriptionPolicy;
  }) => LiveRoomListing;
  getDemoRoomState: (
    roomId: string,
    roleHint?: RoomRole,
  ) => { snapshot: RoomStateSnapshot; chat: ChatMessage[]; role: RoomRole };
  setDemoRoomRole: (roomId: string, role: RoomRole) => void;
  setDemoActiveSpeaker: (roomId: string, userId: string) => void;
  setDemoSelfMuted: (roomId: string, audioMuted: boolean, videoMuted: boolean) => void;
  toggleDemoPublishing: (roomId: string, publishing: boolean) => void;
  addDemoChatMessage: (roomId: string, body: string, role: RoomRole) => void;
  deleteDemoChatMessage: (roomId: string, messageId: string) => void;
  blockDemoUser: (roomId: string, targetUserId: string) => void;
  requestDemoStage: (roomId: string) => void;
  reviewDemoRequest: (roomId: string, requestId: string, approve: boolean) => void;
  inviteDemoUser: (roomId: string, inviteeUserId: string) => void;
  muteDemoGuest: (roomId: string, targetUserId: string, audioMuted: boolean, videoMuted: boolean) => void;
  removeDemoGuest: (roomId: string, targetUserId: string) => void;
  assignDemoRole: (roomId: string, targetUserId: string, role: RoomRole) => void;
  endDemoRoom: (roomId: string) => void;
}

const PreviewContext = createContext<PreviewContextValue | null>(null);

export function PreviewProvider(props: { children: ReactNode }) {
  const initialConfig = getInitialMobileApiConfig();
  const previewAllowed = initialConfig.previewAllowed;

  const [demoModeState, setDemoModeState] = useState<boolean>(() =>
    previewAllowed ? isInitialDemoModeEnabled(initialConfig.envMode) : false,
  );
  const [demoSignedOut, setDemoSignedOut] = useState(false);
  const [demoUser, setDemoUser] = useState<PublicUserProfile>(DEFAULT_DEMO_USER);
  const [viewportId, setViewportId] = useState<PreviewViewportPreset["id"]>("default");
  const [fitToScreen, setFitToScreen] = useState(true);
  const [demoRooms, setDemoRooms] = useState<LiveRoomListing[]>(INITIAL_DEMO_ROOMS);
  const [demoNotifications, setDemoNotifications] = useState<UserNotificationItem[]>(
    createInitialDemoNotifications,
  );
  const [snapshots, setSnapshots] = useState<Record<string, RoomStateSnapshot>>({});
  const [chats, setChats] = useState<Record<string, ChatMessage[]>>({});
  const [roleOverrides, setRoleOverrides] = useState<Record<string, RoomRole>>({});

  // Strictly block Demo Mode outside Web non-production preview environments.
  const demoMode = previewAllowed ? demoModeState : false;

  const setDemoMode = (enabled: boolean) => {
    if (!previewAllowed) return;
    setDemoModeState(enabled);
    if (enabled) setDemoSignedOut(false);
  };

  const updateDemoUser = (patch: { displayName?: string; bio?: string; username?: string }) => {
    const updated: PublicUserProfile = {
      ...demoUser,
      display_name: patch.displayName ?? demoUser.display_name,
      bio: patch.bio ?? demoUser.bio,
      username: patch.username ?? demoUser.username,
    };
    setDemoUser(updated);
    setDemoSignedOut(false);
    return updated;
  };

  const markDemoNotificationRead = (id: string) => {
    setDemoNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read_at: n.read_at ?? Date.now() } : n)),
    );
  };

  const findOrSynthesizeListing = (roomId: string): LiveRoomListing => {
    const existing = demoRooms.find((r) => r.room_id === roomId);
    if (existing) return existing;
    return {
      room_id: roomId || "demo-room-1",
      host_user_id: demoUser.user_id,
      host_username: demoUser.username,
      host_display_name: demoUser.display_name,
      host_avatar_url: null,
      title: `Demo Room ${roomId.slice(0, 8)}`,
      category: "chat",
      cover_url: null,
      room_status: "LIVE",
      stage_capacity: 6,
      stage_count: 3,
      viewer_count: 42,
      audience_subscription_policy: "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO",
      created_at: Date.now() - 1000 * 60 * 5,
    };
  };

  const ensureRoomSeeded = (
    roomId: string,
    roleHint?: RoomRole,
  ): { snapshot: RoomStateSnapshot; chat: ChatMessage[]; role: RoomRole } => {
    const listing = findOrSynthesizeListing(roomId);
    const activeRole =
      roleOverrides[roomId] ??
      roleHint ??
      (listing.host_user_id === demoUser.user_id ? "HOST" : "VIEWER");
    const snap = snapshots[roomId] ?? buildDemoSnapshot(listing, demoUser, activeRole);
    const roomChat = chats[roomId] ?? createInitialDemoChat(listing);
    return { snapshot: snap, chat: roomChat, role: activeRole };
  };

  const createDemoRoom = (input: {
    title: string;
    category: RoomCategory;
    stageCapacity: number;
    audienceSubscriptionPolicy: AudienceSubscriptionPolicy;
  }): LiveRoomListing => {
    const roomId = `demo-live-${Date.now().toString(36)}`;
    const newListing: LiveRoomListing = {
      room_id: roomId,
      host_user_id: demoUser.user_id,
      host_username: demoUser.username,
      host_display_name: demoUser.display_name,
      host_avatar_url: null,
      title: input.title,
      category: input.category,
      cover_url: null,
      room_status: "LIVE",
      stage_capacity: input.stageCapacity,
      stage_count: 1,
      viewer_count: 12,
      audience_subscription_policy: input.audienceSubscriptionPolicy,
      created_at: Date.now(),
    };
    const snap = buildDemoSnapshot(newListing, demoUser, "HOST");
    snap.audience_subscription_policy = input.audienceSubscriptionPolicy;
    setDemoRooms((prev) => [newListing, ...prev]);
    setSnapshots((prev) => ({ ...prev, [roomId]: snap }));
    setChats((prev) => ({ ...prev, [roomId]: createInitialDemoChat(newListing) }));
    setRoleOverrides((prev) => ({ ...prev, [roomId]: "HOST" }));
    return newListing;
  };

  const mutateSnapshot = (
    roomId: string,
    updater: (current: RoomStateSnapshot) => RoomStateSnapshot,
  ) => {
    const seeded = ensureRoomSeeded(roomId);
    setSnapshots((prev) => ({
      ...prev,
      [roomId]: { ...updater(prev[roomId] ?? seeded.snapshot), room_revision: (prev[roomId]?.room_revision ?? seeded.snapshot.room_revision) + 1 },
    }));
  };

  const setDemoRoomRole = (roomId: string, role: RoomRole) => {
    setRoleOverrides((prev) => ({ ...prev, [roomId]: role }));
    mutateSnapshot(roomId, (snap) => {
      const filteredStage = snap.stage_members.filter((m) => m.user_id !== demoUser.user_id);
      const nextStage =
        role === "VIEWER" || role === "MODERATOR"
          ? filteredStage
          : [
              ...filteredStage,
              makeStageMember({
                user_id: demoUser.user_id,
                display_name: demoUser.display_name,
                role,
                slot_index: role === "HOST" ? 1 : filteredStage.length + 1,
              }),
            ];
      return {
        ...snap,
        stage_members: nextStage,
        participants: snap.participants.some((p) => p.user_id === demoUser.user_id)
          ? snap.participants.map((p) => (p.user_id === demoUser.user_id ? { ...p, role } : p))
          : [
              ...snap.participants,
              {
                user_id: demoUser.user_id,
                display_name: demoUser.display_name,
                role,
                joined_at: Date.now(),
                connected: true,
              },
            ],
      };
    });
  };

  const setDemoActiveSpeaker = (roomId: string, userId: string) => {
    mutateSnapshot(roomId, (snap) => ({ ...snap, active_speaker_user_id: userId }));
  };

  const setDemoSelfMuted = (roomId: string, audioMuted: boolean, videoMuted: boolean) => {
    mutateSnapshot(roomId, (snap) => ({
      ...snap,
      stage_members: snap.stage_members.map((m) =>
        m.user_id === demoUser.user_id ? { ...m, audio_muted: audioMuted, video_muted: videoMuted } : m,
      ),
    }));
  };

  const toggleDemoPublishing = (roomId: string, publishing: boolean) => {
    mutateSnapshot(roomId, (snap) => ({
      ...snap,
      stage_members: snap.stage_members.map((m) =>
        m.user_id === demoUser.user_id
          ? { ...m, connected: publishing, video_muted: publishing ? m.video_muted : true }
          : m,
      ),
    }));
  };

  const addDemoChatMessage = (roomId: string, body: string, role: RoomRole) => {
    const seeded = ensureRoomSeeded(roomId, role);
    const msg: ChatMessage = {
      id: `demo-msg-${Date.now().toString(36)}`,
      room_id: roomId,
      user_id: demoUser.user_id,
      display_name: demoUser.display_name,
      role,
      body,
      status: "VISIBLE",
      deleted_by: null,
      created_at: Date.now(),
    };
    setChats((prev) => ({
      ...prev,
      [roomId]: [...(prev[roomId] ?? seeded.chat), msg].slice(-100),
    }));
  };

  const deleteDemoChatMessage = (roomId: string, messageId: string) => {
    const seeded = ensureRoomSeeded(roomId);
    setChats((prev) => ({
      ...prev,
      [roomId]: (prev[roomId] ?? seeded.chat).map((m) =>
        m.id === messageId ? { ...m, status: "DELETED", body: "" } : m,
      ),
    }));
  };

  const blockDemoUser = (roomId: string, targetUserId: string) => {
    const seeded = ensureRoomSeeded(roomId);
    setChats((prev) => ({
      ...prev,
      [roomId]: (prev[roomId] ?? seeded.chat).map((m) =>
        m.user_id === targetUserId ? { ...m, status: "DELETED", body: "" } : m,
      ),
    }));
    mutateSnapshot(roomId, (snap) => ({
      ...snap,
      stage_members: snap.stage_members.filter((m) => m.user_id !== targetUserId),
      pending_guest_requests: snap.pending_guest_requests.filter((r) => r.user_id !== targetUserId),
    }));
  };

  const requestDemoStage = (roomId: string) => {
    mutateSnapshot(roomId, (snap) => {
      if (snap.pending_guest_requests.some((r) => r.user_id === demoUser.user_id)) return snap;
      return {
        ...snap,
        pending_guest_requests: [
          ...snap.pending_guest_requests,
          {
            id: `demo-req-${Date.now().toString(36)}`,
            room_id: roomId,
            user_id: demoUser.user_id,
            display_name: demoUser.display_name,
            status: "PENDING",
            created_at: Date.now(),
            reviewed_at: null,
            reviewed_by: null,
          },
        ],
      };
    });
  };

  const reviewDemoRequest = (roomId: string, requestId: string, approve: boolean) => {
    mutateSnapshot(roomId, (snap) => {
      const target = snap.pending_guest_requests.find((r) => r.id === requestId);
      const remaining = snap.pending_guest_requests.filter((r) => r.id !== requestId);
      if (!target || !approve || snap.stage_members.length >= snap.stage_capacity) {
        return { ...snap, pending_guest_requests: remaining };
      }
      return {
        ...snap,
        pending_guest_requests: remaining,
        stage_members: [
          ...snap.stage_members,
          makeStageMember({
            user_id: target.user_id,
            display_name: target.display_name,
            role: "GUEST",
            slot_index: snap.stage_members.length + 1,
          }),
        ],
      };
    });
  };

  const inviteDemoUser = (roomId: string, inviteeUserId: string) => {
    mutateSnapshot(roomId, (snap) => {
      if (snap.stage_members.length >= snap.stage_capacity) return snap;
      if (snap.stage_members.some((m) => m.user_id === inviteeUserId)) return snap;
      return {
        ...snap,
        stage_members: [
          ...snap.stage_members,
          makeStageMember({
            user_id: inviteeUserId,
            display_name: inviteeUserId,
            role: "GUEST",
            slot_index: snap.stage_members.length + 1,
          }),
        ],
      };
    });
  };

  const muteDemoGuest = (roomId: string, targetUserId: string, audioMuted: boolean, videoMuted: boolean) => {
    mutateSnapshot(roomId, (snap) => ({
      ...snap,
      stage_members: snap.stage_members.map((m) =>
        m.user_id === targetUserId
          ? { ...m, host_muted_audio: audioMuted, host_muted_video: videoMuted }
          : m,
      ),
    }));
  };

  const removeDemoGuest = (roomId: string, targetUserId: string) => {
    mutateSnapshot(roomId, (snap) => ({
      ...snap,
      stage_members: snap.stage_members.filter((m) => m.user_id !== targetUserId),
    }));
  };

  const assignDemoRole = (roomId: string, targetUserId: string, role: RoomRole) => {
    if (role !== "HOST" && role !== "CO_HOST" && role !== "GUEST") return;
    mutateSnapshot(roomId, (snap) => ({
      ...snap,
      stage_members: snap.stage_members.map((m) => (m.user_id === targetUserId ? { ...m, role } : m)),
    }));
  };

  const endDemoRoom = (roomId: string) => {
    setDemoRooms((prev) => prev.filter((r) => r.room_id !== roomId));
  };

  const viewport = PREVIEW_VIEWPORTS.find((v) => v.id === viewportId) ?? PREVIEW_VIEWPORTS[0]!;

  return (
    <PreviewContext.Provider
      value={{
        previewAllowed,
        demoMode,
        setDemoMode,
        demoUser,
        demoSignedOut,
        setDemoSignedOut,
        updateDemoUser,
        viewport,
        setViewportId,
        fitToScreen,
        setFitToScreen,
        demoRooms,
        demoNotifications,
        markDemoNotificationRead,
        createDemoRoom,
        getDemoRoomState: ensureRoomSeeded,
        setDemoRoomRole,
        setDemoActiveSpeaker,
        setDemoSelfMuted,
        toggleDemoPublishing,
        addDemoChatMessage,
        deleteDemoChatMessage,
        blockDemoUser,
        requestDemoStage,
        reviewDemoRequest,
        inviteDemoUser,
        muteDemoGuest,
        removeDemoGuest,
        assignDemoRole,
        endDemoRoom,
      }}
    >
      {props.children}
    </PreviewContext.Provider>
  );
}

export function usePreview(): PreviewContextValue {
  const ctx = useContext(PreviewContext);
  if (!ctx) throw new Error("usePreview must be used inside PreviewProvider");
  return ctx;
}
