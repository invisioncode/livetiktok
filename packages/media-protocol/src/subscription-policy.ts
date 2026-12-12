import type {
  AudienceSubscriptionPolicy,
  MediaPublication,
  RoomRole,
} from "@tiktok-live/shared-types";

export interface ResolveTracksInput {
  viewerRole: RoomRole;
  viewerUserId: string;
  hostUserId: string;
  activeSpeakerUserId: string | null;
  policy: AudienceSubscriptionPolicy;
  publications: MediaPublication[];
  preferredRid?: string;
}

export interface AuthorizedRemoteTrack {
  publisherUserId: string;
  publisherSessionId: string;
  trackName: string;
  kind: "audio" | "video";
  simulcast?: {
    preferredRid: string;
    priorityOrdering: "asciibetical";
    ridNotAvailable: "asciibetical";
  };
}

export function resolveAuthorizedTracks(
  input: ResolveTracksInput,
): AuthorizedRemoteTrack[] {
  const activePubs = input.publications.filter(
    (pub) => pub.status === "active" && pub.user_id !== input.viewerUserId,
  );

  const isStageParticipant =
    input.viewerRole === "HOST" ||
    input.viewerRole === "CO_HOST" ||
    input.viewerRole === "GUEST";

  const selected = activePubs.filter((pub) => {
    if (isStageParticipant) {
      return true;
    }

    if (pub.kind === "audio") {
      return true;
    }

    switch (input.policy) {
      case "AUDIO_ONLY":
        return false;
      case "ALL_STAGE_VIDEO":
        return true;
      case "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO":
        return (
          pub.user_id === input.hostUserId ||
          (input.activeSpeakerUserId !== null &&
            pub.user_id === input.activeSpeakerUserId)
        );
    }
  });

  return selected.map((pub) => {
    const rid =
      input.preferredRid && pub.rids.includes(input.preferredRid)
        ? input.preferredRid
        : pub.rids[0];
    return {
      publisherUserId: pub.user_id,
      publisherSessionId: pub.pub_session_id,
      trackName: pub.track_name,
      kind: pub.kind,
      ...(pub.kind === "video" && rid
        ? {
            simulcast: {
              preferredRid: rid,
              priorityOrdering: "asciibetical" as const,
              ridNotAvailable: "asciibetical" as const,
            },
          }
        : {}),
    };
  });
}
