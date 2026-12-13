import type { AudienceSubscriptionPolicy, PublicUserProfile } from "@tiktok-live/shared-types";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { mobileApi } from "../services/api";
import { readPref, writePref } from "../services/storage";

interface AuthContextValue {
  apiBaseUrl: string;
  setApiBaseUrl: (url: string) => void;
  accessToken: string | null;
  refreshToken: string | null;
  user: PublicUserProfile | null;
  defaultPolicy: AudienceSubscriptionPolicy;
  setDefaultPolicy: (policy: AudienceSubscriptionPolicy) => void;
  preferredRid: "h" | "l";
  setPreferredRid: (rid: "h" | "l") => void;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (input: { username: string; email: string; password: string; displayName: string }) => Promise<void>;
  devQuickSignIn: (userId: string, displayName: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  updateProfile: (input: { displayName?: string; bio?: string }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://localhost:8787";

export function AuthProvider(props: { children: ReactNode }) {
  const [apiBaseUrl, setApiBaseUrlState] = useState(
    () => readPref("lt_api_url") ?? DEFAULT_API_URL,
  );
  const [accessToken, setAccessToken] = useState<string | null>(() => readPref("lt_access_token"));
  const [refreshToken, setRefreshToken] = useState<string | null>(() => readPref("lt_refresh_token"));
  const [user, setUser] = useState<PublicUserProfile | null>(null);
  const [defaultPolicy, setDefaultPolicyState] = useState<AudienceSubscriptionPolicy>(
    () =>
      (readPref("lt_sub_policy") as AudienceSubscriptionPolicy | null) ??
      "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO",
  );
  const [preferredRid, setPreferredRidState] = useState<"h" | "l">(
    () => (readPref("lt_pref_rid") as "h" | "l" | null) ?? "h",
  );
  const [loading, setLoading] = useState(true);

  const setApiBaseUrl = (url: string) => {
    const trimmed = url.trim().replace(/\/+$/, "");
    setApiBaseUrlState(trimmed);
    writePref("lt_api_url", trimmed);
  };

  const setDefaultPolicy = (policy: AudienceSubscriptionPolicy) => {
    setDefaultPolicyState(policy);
    writePref("lt_sub_policy", policy);
  };

  const setPreferredRid = (rid: "h" | "l") => {
    setPreferredRidState(rid);
    writePref("lt_pref_rid", rid);
  };

  const persistAuth = (nextAccess: string, nextRefresh: string | null, nextUser: PublicUserProfile) => {
    setAccessToken(nextAccess);
    writePref("lt_access_token", nextAccess);
    setRefreshToken(nextRefresh);
    writePref("lt_refresh_token", nextRefresh);
    setUser(nextUser);
  };

  useEffect(() => {
    let active = true;
    async function restore() {
      if (!accessToken && !refreshToken) {
        if (active) setLoading(false);
        return;
      }
      try {
        if (accessToken) {
          const me = await mobileApi.getMe(apiBaseUrl, accessToken);
          if (active) setUser(me.user);
        }
      } catch {
        if (refreshToken) {
          try {
            const refreshed = await mobileApi.refresh(apiBaseUrl, refreshToken);
            if (active) {
              persistAuth(refreshed.accessToken, refreshed.refreshToken ?? refreshToken, refreshed.user);
            }
          } catch {
            if (active) {
              setAccessToken(null);
              setRefreshToken(null);
              writePref("lt_access_token", null);
              writePref("lt_refresh_token", null);
            }
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void restore();
    return () => {
      active = false;
    };
  }, []);

  const login = async (identifier: string, password: string) => {
    const res = await mobileApi.login(apiBaseUrl, { identifier, password });
    persistAuth(res.accessToken, res.refreshToken ?? null, res.user);
  };

  const register = async (input: {
    username: string;
    email: string;
    password: string;
    displayName: string;
  }) => {
    const res = await mobileApi.register(apiBaseUrl, input);
    persistAuth(res.accessToken, res.refreshToken ?? null, res.user);
  };

  const devQuickSignIn = async (userId: string, displayName: string) => {
    const res = await mobileApi.devToken(apiBaseUrl, { userId, displayName });
    persistAuth(res.accessToken, null, {
      user_id: res.user.userId,
      username: res.user.userId,
      display_name: res.user.displayName,
      avatar_url: null,
      bio: "",
      account_status: "ACTIVE",
      system_role: res.user.systemRole,
      created_at: Date.now(),
    });
  };

  const refreshUser = async () => {
    if (!accessToken) return;
    const me = await mobileApi.getMe(apiBaseUrl, accessToken);
    setUser(me.user);
  };

  const updateProfile = async (input: { displayName?: string; bio?: string }) => {
    if (!accessToken) return;
    const res = await mobileApi.updateProfile(apiBaseUrl, accessToken, input);
    setUser(res.user);
  };

  const logout = async () => {
    if (refreshToken) {
      await mobileApi.logout(apiBaseUrl, refreshToken).catch(() => undefined);
    }
    setAccessToken(null);
    setRefreshToken(null);
    setUser(null);
    writePref("lt_access_token", null);
    writePref("lt_refresh_token", null);
  };

  return (
    <AuthContext.Provider
      value={{
        apiBaseUrl,
        setApiBaseUrl,
        accessToken,
        refreshToken,
        user,
        defaultPolicy,
        setDefaultPolicy,
        preferredRid,
        setPreferredRid,
        loading,
        login,
        register,
        devQuickSignIn,
        refreshUser,
        updateProfile,
        logout,
      }}
    >
      {props.children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
