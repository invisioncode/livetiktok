import {
  validatePublicApiBaseUrl,
  type AppDeploymentEnvironment,
  type AudienceSubscriptionPolicy,
  type PublicUserProfile,
} from "@tiktok-live/shared-types";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getInitialMobileApiConfig } from "../config/env";
import { usePreview } from "../preview/PreviewContext";
import { mobileApi } from "../services/api";
import { clearAuthTokens, readStoredValue, writeStoredValue } from "../services/storage";

interface AuthContextValue {
  envMode: AppDeploymentEnvironment;
  allowDevAuth: boolean;
  apiBaseUrl: string;
  apiUrlError: string | null;
  setApiBaseUrl: (url: string) => Promise<{ ok: boolean; error: string | null }>;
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
  rotateSessionIfPossible: () => Promise<string | null>;
  updateProfile: (input: { displayName?: string; bio?: string }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider(props: { children: ReactNode }) {
  const preview = usePreview();
  const initialConfig = getInitialMobileApiConfig();
  const [envMode] = useState<AppDeploymentEnvironment>(initialConfig.envMode);
  const [allowDevAuth] = useState<boolean>(initialConfig.allowDevAuth);
  const [apiBaseUrl, setApiBaseUrlState] = useState<string>(initialConfig.validation.normalizedUrl);
  const [apiUrlError, setApiUrlError] = useState<string | null>(initialConfig.validation.error);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUserProfile | null>(null);
  const [defaultPolicy, setDefaultPolicyState] = useState<AudienceSubscriptionPolicy>(
    "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO",
  );
  const [preferredRid, setPreferredRidState] = useState<"h" | "l">("h");
  const [loading, setLoading] = useState(true);

  const assertApiReady = (): string => {
    const check = validatePublicApiBaseUrl(apiBaseUrl, envMode);
    if (!check.valid || !check.normalizedUrl) {
      throw new Error(check.error ?? "API Base URL is not configured safely");
    }
    return check.normalizedUrl;
  };

  const setApiBaseUrl = async (url: string): Promise<{ ok: boolean; error: string | null }> => {
    const check = validatePublicApiBaseUrl(url, envMode);
    if (!check.valid) {
      setApiUrlError(check.error);
      return { ok: false, error: check.error };
    }
    setApiUrlError(null);
    setApiBaseUrlState(check.normalizedUrl);
    await writeStoredValue("lt_api_url", check.normalizedUrl);
    return { ok: true, error: null };
  };

  const setDefaultPolicy = (policy: AudienceSubscriptionPolicy) => {
    setDefaultPolicyState(policy);
    void writeStoredValue("lt_sub_policy", policy);
  };

  const setPreferredRid = (rid: "h" | "l") => {
    setPreferredRidState(rid);
    void writeStoredValue("lt_pref_rid", rid);
  };

  const persistAuth = async (
    nextAccess: string,
    nextRefresh: string | null,
    nextUser: PublicUserProfile,
  ) => {
    setAccessToken(nextAccess);
    setRefreshToken(nextRefresh);
    setUser(nextUser);
    await Promise.all([
      writeStoredValue("lt_access_token", nextAccess),
      writeStoredValue("lt_refresh_token", nextRefresh),
    ]);
  };

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const [storedUrl, storedAccess, storedRefresh, storedPolicy, storedRid] = await Promise.all([
          readStoredValue("lt_api_url"),
          readStoredValue("lt_access_token"),
          readStoredValue("lt_refresh_token"),
          readStoredValue("lt_sub_policy"),
          readStoredValue("lt_pref_rid"),
        ]);

        if (!active) return;

        if (storedPolicy === "HOST_PLUS_ACTIVE_SPEAKER_VIDEO_ALL_STAGE_AUDIO" || storedPolicy === "ALL_STAGE_VIDEO" || storedPolicy === "AUDIO_ONLY") {
          setDefaultPolicyState(storedPolicy);
        }
        if (storedRid === "h" || storedRid === "l") {
          setPreferredRidState(storedRid);
        }

        let effectiveUrl = initialConfig.validation.normalizedUrl;
        let effectiveError = initialConfig.validation.error;
        if (storedUrl && envMode === "development") {
          const check = validatePublicApiBaseUrl(storedUrl, envMode);
          if (check.valid) {
            effectiveUrl = check.normalizedUrl;
            effectiveError = null;
          }
        }
        setApiBaseUrlState(effectiveUrl);
        setApiUrlError(effectiveError);

        if (effectiveError || !effectiveUrl) {
          return;
        }

        if (storedAccess) {
          try {
            const me = await mobileApi.getMe(effectiveUrl, storedAccess);
            if (!active) return;
            setAccessToken(storedAccess);
            setRefreshToken(storedRefresh);
            setUser(me.user);
            return;
          } catch {
            // Access token likely expired; fall through to refresh token rotation below
          }
        }

        if (storedRefresh) {
          try {
            const rotated = await mobileApi.refresh(effectiveUrl, storedRefresh);
            if (!active) return;
            await persistAuth(
              rotated.accessToken,
              rotated.refreshToken ?? storedRefresh,
              rotated.user,
            );
            return;
          } catch {
            await clearAuthTokens();
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const rotateSessionIfPossible = async (): Promise<string | null> => {
    if (!refreshToken) return null;
    const targetUrl = assertApiReady();
    try {
      const rotated = await mobileApi.refresh(targetUrl, refreshToken);
      await persistAuth(rotated.accessToken, rotated.refreshToken ?? refreshToken, rotated.user);
      return rotated.accessToken;
    } catch {
      await clearAuthTokens();
      setAccessToken(null);
      setRefreshToken(null);
      setUser(null);
      return null;
    }
  };

  const login = async (identifier: string, password: string) => {
    if (preview.demoMode) {
      preview.updateDemoUser({
        username: identifier || preview.demoUser.username,
        displayName: preview.demoUser.display_name,
      });
      return;
    }
    const targetUrl = assertApiReady();
    const res = await mobileApi.login(targetUrl, { identifier, password });
    await persistAuth(res.accessToken, res.refreshToken ?? null, res.user);
  };

  const register = async (input: {
    username: string;
    email: string;
    password: string;
    displayName: string;
  }) => {
    if (preview.demoMode) {
      preview.updateDemoUser({
        username: input.username,
        displayName: input.displayName,
      });
      return;
    }
    const targetUrl = assertApiReady();
    const res = await mobileApi.register(targetUrl, input);
    await persistAuth(res.accessToken, res.refreshToken ?? null, res.user);
  };

  const devQuickSignIn = async (userId: string, displayName: string) => {
    if (preview.demoMode) {
      preview.updateDemoUser({ username: userId, displayName });
      return;
    }
    if (!allowDevAuth) {
      throw new Error("Dev quick sign-in is disabled in staging/production builds");
    }
    const targetUrl = assertApiReady();
    const res = await mobileApi.devToken(targetUrl, { userId, displayName });
    await persistAuth(res.accessToken, null, {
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
    if (preview.demoMode) return;
    const targetUrl = assertApiReady();
    if (!accessToken) {
      const rotatedToken = await rotateSessionIfPossible();
      if (!rotatedToken) return;
      const me = await mobileApi.getMe(targetUrl, rotatedToken);
      setUser(me.user);
      return;
    }
    try {
      const me = await mobileApi.getMe(targetUrl, accessToken);
      setUser(me.user);
    } catch {
      const rotatedToken = await rotateSessionIfPossible();
      if (!rotatedToken) throw new Error("Session expired");
      const me = await mobileApi.getMe(targetUrl, rotatedToken);
      setUser(me.user);
    }
  };

  const updateProfile = async (input: { displayName?: string; bio?: string }) => {
    if (preview.demoMode) {
      preview.updateDemoUser(input);
      return;
    }
    const targetUrl = assertApiReady();
    let tokenToUse = accessToken;
    if (!tokenToUse) {
      tokenToUse = await rotateSessionIfPossible();
    }
    if (!tokenToUse) throw new Error("Not authenticated");
    const res = await mobileApi.updateProfile(targetUrl, tokenToUse, input);
    setUser(res.user);
  };

  const logout = async () => {
    if (preview.demoMode) {
      preview.setDemoSignedOut(true);
      return;
    }
    try {
      const targetUrl = validatePublicApiBaseUrl(apiBaseUrl, envMode).normalizedUrl;
      if (refreshToken && targetUrl) {
        await mobileApi.logout(targetUrl, refreshToken).catch(() => undefined);
      }
    } finally {
      setAccessToken(null);
      setRefreshToken(null);
      setUser(null);
      await clearAuthTokens();
    }
  };

  const effectiveLoading = preview.demoMode ? false : loading;
  const effectiveUser = preview.demoMode
    ? preview.demoSignedOut
      ? null
      : preview.demoUser
    : user;
  const effectiveAccessToken = preview.demoMode
    ? preview.demoSignedOut
      ? null
      : "demo-preview-token"
    : accessToken;

  return (
    <AuthContext.Provider
      value={{
        envMode,
        allowDevAuth,
        apiBaseUrl,
        apiUrlError,
        setApiBaseUrl,
        accessToken: effectiveAccessToken,
        refreshToken,
        user: effectiveUser,
        defaultPolicy,
        setDefaultPolicy,
        preferredRid,
        setPreferredRid,
        loading: effectiveLoading,
        login,
        register,
        devQuickSignIn,
        refreshUser,
        rotateSessionIfPossible,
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
