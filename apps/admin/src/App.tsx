import {
  validatePublicApiBaseUrl,
  type AppDeploymentEnvironment,
  type RoomStateSnapshot,
} from "@tiktok-live/shared-types";
import { useCallback, useEffect, useState } from "react";

function getAdminEnv(): AppDeploymentEnvironment {
  const raw = String(import.meta.env.VITE_APP_ENV ?? "").trim().toLowerCase();
  if (raw === "development" || raw === "staging" || raw === "production") {
    return raw;
  }
  return import.meta.env.PROD ? "production" : "development";
}

interface OverviewResponse {
  health: { ok: boolean; environment: string; ts: number };
  metrics: {
    activeRooms: number;
    activeStagePublishers: number;
    activeViewers: number;
    totalUsers: number;
    activeUsers: number;
    restrictedUsers: number;
    openReports: number;
    estimatedHourlyEgressGb: number;
  };
  guardrails: {
    admissionDisabled: boolean;
    maxActiveRooms: number;
    maxViewersPerRoom: number;
    maxStageCapacity: number;
    budgetWarningGb: number;
    budgetHardCapGb: number;
  };
}

interface AdminUserRow {
  user_id: string;
  username: string;
  email: string;
  display_name: string;
  system_role: "USER" | "ADMIN";
  account_status: "ACTIVE" | "SUSPENDED" | "BANNED";
  created_at: number;
}

interface AdminRoomRow {
  room_id: string;
  title: string;
  category: string;
  room_status: string;
  host_user_id: string;
  host_display_name: string;
  host_username: string;
  stage_count: number;
  stage_capacity: number;
  viewer_count: number;
  created_at: number;
}

interface AdminReportRow {
  id: string;
  reporter_user_id: string;
  target_user_id: string | null;
  room_id: string | null;
  reason: string;
  details: string;
  status: "OPEN" | "RESOLVED" | "DISMISSED";
  resolution_note: string | null;
  created_at: number;
}

interface AuditLogRow {
  id: string;
  actor_user_id: string;
  action: string;
  target_type: string;
  target_id: string;
  metadata_json: string;
  created_at: number;
}

type AdminTab = "overview" | "rooms" | "users" | "reports" | "audit";

export function App() {
  const appEnv = getAdminEnv();
  const initialValidation = validatePublicApiBaseUrl(import.meta.env.VITE_API_BASE_URL, appEnv);
  const allowDevAdminLogin = import.meta.env.DEV && appEnv === "development";

  const [apiBaseUrl, setApiBaseUrl] = useState(initialValidation.normalizedUrl);
  const [configError, setConfigError] = useState<string | null>(initialValidation.error);
  const [token, setToken] = useState<string | null>(null);
  const [adminName, setAdminName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [tab, setTab] = useState<AdminTab>("overview");
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [maxRoomsInput, setMaxRoomsInput] = useState("50");
  const [maxViewersInput, setMaxViewersInput] = useState("500");
  const [maxStageInput, setMaxStageInput] = useState("6");
  const [budgetWarnInput, setBudgetWarnInput] = useState("500");
  const [budgetCapInput, setBudgetCapInput] = useState("950");
  const [rooms, setRooms] = useState<AdminRoomRow[]>([]);
  const [inspectedRoom, setInspectedRoom] = useState<RoomStateSnapshot | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [reports, setReports] = useState<AdminReportRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);

  const adminFetch = useCallback(
    async <T,>(path: string, init?: RequestInit, authToken = token): Promise<T> => {
      const res = await fetch(`${apiBaseUrl.replace(/\/+$/, "")}${path}`, {
        ...init,
        headers: {
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          ...(init?.body ? { "Content-Type": "application/json" } : {}),
        },
      });
      const data = (await res.json()) as T & { error?: { code: string; message: string } };
      if (!res.ok) {
        throw new Error(`${data.error?.code ?? res.status}: ${data.error?.message ?? "Request failed"}`);
      }
      return data;
    },
    [apiBaseUrl, token],
  );

  const refreshData = useCallback(async () => {
    if (!token) return;
    try {
      setError(null);
      if (tab === "overview") {
        const res = await adminFetch<OverviewResponse>("/api/v1/admin/overview");
        setOverview(res);
        setMaxRoomsInput(String(res.guardrails.maxActiveRooms));
        setMaxViewersInput(String(res.guardrails.maxViewersPerRoom));
        setMaxStageInput(String(res.guardrails.maxStageCapacity));
        setBudgetWarnInput(String(res.guardrails.budgetWarningGb));
        setBudgetCapInput(String(res.guardrails.budgetHardCapGb));
      } else if (tab === "rooms") {
        const res = await adminFetch<{ rooms: AdminRoomRow[] }>("/api/v1/admin/rooms");
        setRooms(res.rooms);
      } else if (tab === "users") {
        const qs = userSearch.trim() ? `?q=${encodeURIComponent(userSearch.trim())}` : "";
        const res = await adminFetch<{ users: AdminUserRow[] }>(`/api/v1/admin/users${qs}`);
        setUsers(res.users);
      } else if (tab === "reports") {
        const res = await adminFetch<{ reports: AdminReportRow[] }>("/api/v1/admin/reports");
        setReports(res.reports);
      } else if (tab === "audit") {
        const res = await adminFetch<{ logs: AuditLogRow[] }>("/api/v1/admin/audit-logs");
        setAuditLogs(res.logs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [token, tab, userSearch, adminFetch]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  async function handleLogin() {
    const check = validatePublicApiBaseUrl(apiBaseUrl, appEnv);
    if (!check.valid) {
      setConfigError(check.error);
      return;
    }
    setConfigError(null);
    try {
      setError(null);
      const res = await adminFetch<{
        accessToken: string;
        user: { display_name: string; system_role: string };
      }>(
        "/api/v1/auth/login",
        { method: "POST", body: JSON.stringify({ identifier, password }) },
        null,
      );
      if (res.user.system_role !== "ADMIN") {
        throw new Error("Account does not hold ADMIN privileges");
      }
      setToken(res.accessToken);
      setAdminName(res.user.display_name);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleDevAdminLogin() {
    if (!allowDevAdminLogin) return;
    try {
      setError(null);
      const res = await adminFetch<{
        accessToken: string;
        user: { displayName: string; systemRole: string };
      }>(
        "/api/v1/dev/token",
        {
          method: "POST",
          body: JSON.stringify({ userId: "ops-admin", displayName: "Ops Admin", systemRole: "ADMIN" }),
        },
        null,
      );
      setToken(res.accessToken);
      setAdminName(res.user.displayName);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  if (!token) {
    return (
      <div style={{ maxWidth: 420, margin: "72px auto", padding: 24, background: "#14161f", borderRadius: 12, border: "1px solid #272b3f" }}>
        <h2 style={{ marginTop: 0 }}>LiveTikTok Admin Console</h2>
        <p style={{ color: "#94a3b8", fontSize: 13 }}>
          Environment: <strong>{appEnv}</strong> · Protected by Worker RBAC & Cloudflare Access.
        </p>
        {(configError || error) && (
          <div style={{ background: "#451a1a", color: "#fca5a5", padding: 10, borderRadius: 8, marginBottom: 12, fontSize: 13 }}>
            {configError ?? error}
          </div>
        )}
        <div style={{ display: "grid", gap: 10 }}>
          <input
            value={apiBaseUrl}
            disabled={appEnv !== "development"}
            onChange={(e) => {
              setApiBaseUrl(e.target.value);
              const check = validatePublicApiBaseUrl(e.target.value, appEnv);
              setConfigError(check.valid ? null : check.error);
            }}
            placeholder="API Base URL (HTTPS)"
            style={inputStyle}
          />
          <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="Admin email or username" style={inputStyle} />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" style={inputStyle} />
          <button
            disabled={Boolean(configError) || !identifier || !password}
            onClick={() => void handleLogin()}
            style={primaryBtn}
          >
            Sign In (ADMIN)
          </button>
          {allowDevAdminLogin && (
            <button onClick={() => void handleDevAdminLogin()} style={secondaryBtn}>
              Local Dev Admin Token (Dev Only)
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", padding: 20 }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, borderBottom: "1px solid #272b3f", paddingBottom: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>LiveTikTok Operations & Moderation</h1>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>Signed in as {adminName} · {apiBaseUrl}</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={() => void refreshData()} style={secondaryBtn}>Refresh</button>
          <button onClick={() => setToken(null)} style={dangerBtn}>Sign Out</button>
        </div>
      </header>

      <nav style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {(["overview", "rooms", "users", "reports", "audit"] as AdminTab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={tab === t ? primaryBtn : secondaryBtn}
          >
            {t.toUpperCase()}
          </button>
        ))}
      </nav>

      {error && <div style={{ background: "#451a1a", color: "#fca5a5", padding: 10, borderRadius: 8, marginBottom: 14 }}>{error}</div>}

      {tab === "overview" && overview && (
        <div style={{ display: "grid", gap: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
            <MetricCard label="Active Rooms" value={String(overview.metrics.activeRooms)} />
            <MetricCard label="Stage Publishers" value={String(overview.metrics.activeStagePublishers)} />
            <MetricCard label="Connected Viewers" value={String(overview.metrics.activeViewers)} />
            <MetricCard label="Open Reports" value={String(overview.metrics.openReports)} />
            <MetricCard label="Est. Egress / hr" value={`${overview.metrics.estimatedHourlyEgressGb} GB`} />
            <MetricCard label="Total / Restricted Users" value={`${overview.metrics.totalUsers} / ${overview.metrics.restrictedUsers}`} />
          </div>

          <div style={{ background: "#14161f", border: "1px solid #272b3f", borderRadius: 12, padding: 16 }}>
            <h3 style={{ marginTop: 0 }}>Operational Guardrails & KV Emergency Kill-Switch</h3>
            <p style={{ color: "#94a3b8", fontSize: 13 }}>
              Environment: <strong>{overview.health.environment}</strong> | Free tier allowance: 1,000 GB/mo shared SFU+TURN egress
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
              <button
                style={overview.guardrails.admissionDisabled ? primaryBtn : dangerBtn}
                onClick={() =>
                  void adminFetch("/api/v1/admin/guardrails", {
                    method: "PUT",
                    body: JSON.stringify({ admissionDisabled: !overview.guardrails.admissionDisabled }),
                  }).then(refreshData)
                }
              >
                {overview.guardrails.admissionDisabled ? "Resume New Sessions (Clear Kill-Switch)" : "Activate Emergency Admission Kill-Switch"}
              </button>
              <span style={{ fontSize: 13, color: "#cbd5e1" }}>
                Current: maxActiveRooms={overview.guardrails.maxActiveRooms} · maxViewersPerRoom={overview.guardrails.maxViewersPerRoom} · maxStageCapacity={overview.guardrails.maxStageCapacity}
              </span>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              <label style={{ fontSize: 12, display: "grid", gap: 4 }}>
                Max Active Rooms
                <input style={inputStyle} type="number" value={maxRoomsInput} onChange={(e) => setMaxRoomsInput(e.target.value)} />
              </label>
              <label style={{ fontSize: 12, display: "grid", gap: 4 }}>
                Max Viewers / Room
                <input style={inputStyle} type="number" value={maxViewersInput} onChange={(e) => setMaxViewersInput(e.target.value)} />
              </label>
              <label style={{ fontSize: 12, display: "grid", gap: 4 }}>
                Max Stage Capacity
                <input style={inputStyle} type="number" value={maxStageInput} onChange={(e) => setMaxStageInput(e.target.value)} />
              </label>
              <label style={{ fontSize: 12, display: "grid", gap: 4 }}>
                Budget Warn (GB)
                <input style={inputStyle} type="number" value={budgetWarnInput} onChange={(e) => setBudgetWarnInput(e.target.value)} />
              </label>
              <label style={{ fontSize: 12, display: "grid", gap: 4 }}>
                Budget Hard Cap (GB)
                <input style={inputStyle} type="number" value={budgetCapInput} onChange={(e) => setBudgetCapInput(e.target.value)} />
              </label>
              <button
                style={primaryBtn}
                onClick={() =>
                  void adminFetch("/api/v1/admin/guardrails", {
                    method: "PUT",
                    body: JSON.stringify({
                      maxActiveRooms: Number(maxRoomsInput),
                      maxViewersPerRoom: Number(maxViewersInput),
                      maxStageCapacity: Number(maxStageInput),
                      budgetWarningGb: Number(budgetWarnInput),
                      budgetHardCapGb: Number(budgetCapInput),
                    }),
                  }).then(refreshData)
                }
              >
                Save Limits
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === "rooms" && (
        <div style={{ display: "grid", gap: 16 }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Title</th>
                <th style={thStyle}>Host</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Stage / Viewers</th>
                <th style={thStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rooms.map((r) => (
                <tr key={r.room_id}>
                  <td style={tdStyle}>{r.title}<div style={{ fontSize: 11, color: "#64748b" }}>{r.room_id}</div></td>
                  <td style={tdStyle}>{r.host_display_name} (@{r.host_username})</td>
                  <td style={tdStyle}>{r.room_status}</td>
                  <td style={tdStyle}>{r.stage_count}/{r.stage_capacity} stage · {r.viewer_count} viewers</td>
                  <td style={tdStyle}>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        style={secondaryBtn}
                        onClick={() =>
                          void adminFetch<{ room: RoomStateSnapshot }>(`/api/v1/admin/rooms/${r.room_id}`)
                            .then((res) => setInspectedRoom(res.room))
                        }
                      >
                        Inspect DO
                      </button>
                      {r.room_status !== "ENDED" && (
                        <button
                          style={dangerBtn}
                          onClick={() =>
                            void adminFetch(`/api/v1/admin/rooms/${r.room_id}/force-end`, { method: "POST" }).then(refreshData)
                          }
                        >
                          Force End
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {inspectedRoom && (
            <div style={{ background: "#14161f", border: "1px solid #272b3f", borderRadius: 12, padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <h3 style={{ marginTop: 0 }}>RoomDO Live Snapshot: {inspectedRoom.title}</h3>
                <button style={secondaryBtn} onClick={() => setInspectedRoom(null)}>Close</button>
              </div>
              <pre style={{ fontSize: 12, overflowX: "auto", color: "#cbd5e1" }}>
                {JSON.stringify(
                  {
                    room_status: inspectedRoom.room_status,
                    stage_members: inspectedRoom.stage_members,
                    media_publications: inspectedRoom.media_publications,
                    viewer_count: inspectedRoom.viewer_count,
                  },
                  null,
                  2,
                )}
              </pre>
            </div>
          )}
        </div>
      )}

      {tab === "users" && (
        <div style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "flex", gap: 8 }}>
            <input value={userSearch} onChange={(e) => setUserSearch(e.target.value)} placeholder="Search username, email, name..." style={inputStyle} />
            <button style={secondaryBtn} onClick={() => void refreshData()}>Filter</button>
          </div>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>User</th>
                <th style={thStyle}>Role</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Moderation</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.user_id}>
                  <td style={tdStyle}>{u.display_name} (@{u.username})<div style={{ fontSize: 11, color: "#64748b" }}>{u.email}</div></td>
                  <td style={tdStyle}>{u.system_role}</td>
                  <td style={tdStyle}>{u.account_status}</td>
                  <td style={tdStyle}>
                    <div style={{ display: "flex", gap: 6 }}>
                      {u.account_status !== "ACTIVE" && (
                        <button style={secondaryBtn} onClick={() => void adminFetch(`/api/v1/admin/users/${u.user_id}/status`, { method: "PATCH", body: JSON.stringify({ accountStatus: "ACTIVE" }) }).then(refreshData)}>Activate</button>
                      )}
                      {u.account_status === "ACTIVE" && u.system_role !== "ADMIN" && (
                        <>
                          <button style={secondaryBtn} onClick={() => void adminFetch(`/api/v1/admin/users/${u.user_id}/status`, { method: "PATCH", body: JSON.stringify({ accountStatus: "SUSPENDED", reason: "Moderator suspend" }) }).then(refreshData)}>Suspend</button>
                          <button style={dangerBtn} onClick={() => void adminFetch(`/api/v1/admin/users/${u.user_id}/status`, { method: "PATCH", body: JSON.stringify({ accountStatus: "BANNED", reason: "Moderator ban" }) }).then(refreshData)}>Ban</button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "reports" && (
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>Reason</th>
              <th style={thStyle}>Room / Target</th>
              <th style={thStyle}>Status</th>
              <th style={thStyle}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {reports.map((rep) => (
              <tr key={rep.id}>
                <td style={tdStyle}><strong>{rep.reason}</strong><div style={{ fontSize: 12, color: "#94a3b8" }}>{rep.details}</div></td>
                <td style={tdStyle}>room={rep.room_id ?? "-"}<br />target={rep.target_user_id ?? "-"}</td>
                <td style={tdStyle}>{rep.status}</td>
                <td style={tdStyle}>
                  {rep.status === "OPEN" && (
                    <div style={{ display: "flex", gap: 6 }}>
                      <button style={primaryBtn} onClick={() => void adminFetch(`/api/v1/admin/reports/${rep.id}`, { method: "PATCH", body: JSON.stringify({ status: "RESOLVED", resolutionNote: "Resolved in console" }) }).then(refreshData)}>Resolve</button>
                      <button style={secondaryBtn} onClick={() => void adminFetch(`/api/v1/admin/reports/${rep.id}`, { method: "PATCH", body: JSON.stringify({ status: "DISMISSED", resolutionNote: "Dismissed" }) }).then(refreshData)}>Dismiss</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {tab === "audit" && (
        <table style={tableStyle}>
          <thead>
            <tr>
              <th style={thStyle}>Time</th>
              <th style={thStyle}>Actor</th>
              <th style={thStyle}>Action</th>
              <th style={thStyle}>Target</th>
              <th style={thStyle}>Metadata</th>
            </tr>
          </thead>
          <tbody>
            {auditLogs.map((l) => (
              <tr key={l.id}>
                <td style={tdStyle}>{new Date(l.created_at).toLocaleString()}</td>
                <td style={tdStyle}>{l.actor_user_id}</td>
                <td style={tdStyle}>{l.action}</td>
                <td style={tdStyle}>{l.target_type}:{l.target_id}</td>
                <td style={tdStyle}><code>{l.metadata_json}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function MetricCard(props: { label: string; value: string }) {
  return (
    <div style={{ background: "#14161f", border: "1px solid #272b3f", borderRadius: 12, padding: 14 }}>
      <div style={{ color: "#94a3b8", fontSize: 12 }}>{props.label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{props.value}</div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  background: "#090b10",
  color: "#f8fafc",
  border: "1px solid #272b3f",
  borderRadius: 8,
  padding: "8px 12px",
};

const primaryBtn: React.CSSProperties = {
  background: "#fe2c55",
  color: "#fff",
  border: "none",
  borderRadius: 8,
  padding: "8px 14px",
  fontWeight: 700,
  cursor: "pointer",
};

const secondaryBtn: React.CSSProperties = {
  background: "#1c1f2e",
  color: "#f8fafc",
  border: "1px solid #272b3f",
  borderRadius: 8,
  padding: "8px 14px",
  fontWeight: 600,
  cursor: "pointer",
};

const dangerBtn: React.CSSProperties = {
  background: "#dc2626",
  color: "#fff",
  border: "none",
  borderRadius: 8,
  padding: "8px 14px",
  fontWeight: 700,
  cursor: "pointer",
};

const tableStyle: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  background: "#14161f",
  borderRadius: 12,
  overflow: "hidden",
};

const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: 12,
  borderBottom: "1px solid #272b3f",
  color: "#94a3b8",
  fontSize: 12,
};

const tdStyle: React.CSSProperties = {
  padding: 12,
  borderBottom: "1px solid #1c1f2e",
  fontSize: 13,
};
