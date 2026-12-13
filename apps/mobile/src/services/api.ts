import type {
  AudienceSubscriptionPolicy,
  LiveRoomListing,
  PublicUserProfile,
  RoomCategory,
  RoomRole,
  RoomStateSnapshot,
  UserNotificationItem,
} from "@tiktok-live/shared-types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  baseUrl: string,
  path: string,
  options?: RequestInit & { token?: string },
): Promise<T> {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const headers: Record<string, string> = {
    ...(options?.body && !(options.body instanceof ArrayBuffer) && typeof options.body === "string"
      ? { "Content-Type": "application/json" }
      : {}),
    ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...(options?.headers as Record<string, string> | undefined),
  };

  const res = await fetch(`${cleanBase}${path}`, {
    ...options,
    headers,
  });
  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    const err = parsed.error as { code?: string; message?: string } | undefined;
    throw new ApiError(res.status, err?.code ?? String(res.status), err?.message ?? "Request failed");
  }
  return parsed as T;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken?: string;
  user: PublicUserProfile;
}

export const mobileApi = {
  register(baseUrl: string, input: { username: string; email: string; password: string; displayName: string }) {
    return apiRequest<AuthResponse>(baseUrl, "/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
  login(baseUrl: string, input: { identifier: string; password: string }) {
    return apiRequest<AuthResponse>(baseUrl, "/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
  devToken(baseUrl: string, input: { userId: string; displayName: string }) {
    return apiRequest<{
      accessToken: string;
      user: { userId: string; displayName: string; systemRole: "USER" | "ADMIN" };
    }>(baseUrl, "/api/v1/dev/token", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
  refresh(baseUrl: string, refreshToken: string) {
    return apiRequest<AuthResponse>(baseUrl, "/api/v1/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
  },
  logout(baseUrl: string, refreshToken: string) {
    return apiRequest<{ ok: boolean }>(baseUrl, "/api/v1/auth/logout", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
  },
  getMe(baseUrl: string, token: string) {
    return apiRequest<{ user: PublicUserProfile }>(baseUrl, "/api/v1/auth/me", { token });
  },
  updateProfile(
    baseUrl: string,
    token: string,
    input: { displayName?: string; bio?: string; avatarUrl?: string | null },
  ) {
    return apiRequest<{ user: PublicUserProfile }>(baseUrl, "/api/v1/users/me/profile", {
      method: "PUT",
      token,
      body: JSON.stringify(input),
    });
  },
  listLiveRooms(baseUrl: string, params?: { q?: string; category?: string; limit?: number; offset?: number }) {
    const sp = new URLSearchParams();
    if (params?.q) sp.set("q", params.q);
    if (params?.category && params.category !== "all") sp.set("category", params.category);
    if (params?.limit) sp.set("limit", String(params.limit));
    if (params?.offset) sp.set("offset", String(params.offset));
    const qs = sp.toString();
    return apiRequest<{ rooms: LiveRoomListing[] }>(baseUrl, `/api/v1/rooms${qs ? `?${qs}` : ""}`);
  },
  createRoom(
    baseUrl: string,
    token: string,
    input: {
      title: string;
      category: RoomCategory;
      stageCapacity: number;
      audienceSubscriptionPolicy: AudienceSubscriptionPolicy;
    },
  ) {
    return apiRequest<{ room: RoomStateSnapshot; roomToken: string }>(baseUrl, "/api/v1/rooms", {
      method: "POST",
      token,
      body: JSON.stringify(input),
    });
  },
  joinRoom(baseUrl: string, token: string, roomId: string) {
    return apiRequest<{ room: RoomStateSnapshot; role: RoomRole; roomToken: string }>(
      baseUrl,
      `/api/v1/rooms/${roomId}/join`,
      { method: "POST", token },
    );
  },
  listNotifications(baseUrl: string, token: string) {
    return apiRequest<{ notifications: UserNotificationItem[] }>(baseUrl, "/api/v1/notifications", {
      token,
    });
  },
  markNotificationRead(baseUrl: string, token: string, notificationId: string) {
    return apiRequest<{ ok: boolean }>(baseUrl, `/api/v1/notifications/${notificationId}/read`, {
      method: "POST",
      token,
    });
  },
  submitReport(
    baseUrl: string,
    token: string,
    input: { roomId?: string; targetUserId?: string; reason: string; details?: string },
  ) {
    return apiRequest<{ reportId: string; status: string }>(baseUrl, "/api/v1/reports", {
      method: "POST",
      token,
      body: JSON.stringify(input),
    });
  },
};
