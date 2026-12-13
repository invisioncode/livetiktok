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

export interface ExistingRemoteSubscription {
  publisherSessionId: string;
  trackName: string;
  mid: string;
  kind: "audio" | "video";
  preferredRid?: string | null;
}

export interface SubscriptionDelta {
  toAdd: AuthorizedRemoteTrack[];
  toRemove: ExistingRemoteSubscription[];
  toUpdate: Array<{ mid: string; preferredRid: string }>;
}

export function trackLocatorKey(publisherSessionId: string, trackName: string): string {
  return `${publisherSessionId}:${trackName}`;
}

export function computeSubscriptionDelta(
  desired: AuthorizedRemoteTrack[],
  existing: ExistingRemoteSubscription[],
): SubscriptionDelta {
  const desiredMap = new Map<string, AuthorizedRemoteTrack>();
  for (const track of desired) {
    desiredMap.set(trackLocatorKey(track.publisherSessionId, track.trackName), track);
  }

  const existingMap = new Map<string, ExistingRemoteSubscription>();
  for (const sub of existing) {
    existingMap.set(trackLocatorKey(sub.publisherSessionId, sub.trackName), sub);
  }

  const toAdd: AuthorizedRemoteTrack[] = [];
  const toUpdate: Array<{ mid: string; preferredRid: string }> = [];
  const toRemove: ExistingRemoteSubscription[] = [];

  for (const [key, track] of desiredMap) {
    const current = existingMap.get(key);
    if (!current) {
      toAdd.push(track);
      continue;
    }
    const desiredRid = track.simulcast?.preferredRid;
    if (desiredRid && current.preferredRid !== desiredRid) {
      toUpdate.push({ mid: current.mid, preferredRid: desiredRid });
    }
  }

  for (const [key, sub] of existingMap) {
    if (!desiredMap.has(key)) {
      toRemove.push(sub);
    }
  }

  return { toAdd, toRemove, toUpdate };
}
