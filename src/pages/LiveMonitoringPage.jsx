import React, { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { Navigate } from "react-router-dom";
import {
  Activity, MapPin, Globe, Clock, LogIn, LogOut, Users, RefreshCw,
  Download, Search, Monitor, Smartphone, Tablet, ShieldCheck, X,
  Calendar, ExternalLink, Pause, Play, ChevronRight, Timer,
  Building, Mail, Cpu, Wifi
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { API_BASE_URL } from "../constants/theme";
import { ROLES } from "../constants/menu";
import Pagination from "../components/ui/Pagination";

const ROLE_LABELS = ROLES.reduce((acc, r) => {
  acc[r.id] = r.label;
  return acc;
}, {});

const ROLE_BADGE_STYLES = {
  super_admin: "bg-indigo-50 text-indigo-700 border-indigo-200",
  admin: "bg-purple-50 text-purple-700 border-purple-200",
  ceo: "bg-sky-50 text-sky-800 border-sky-200",
  chairman: "bg-violet-50 text-violet-700 border-violet-200",
  financial_officer: "bg-teal-50 text-teal-800 border-teal-200",
  accountant: "bg-emerald-50 text-emerald-800 border-emerald-200",
  user: "bg-slate-100 text-slate-700 border-slate-200",
};

const formatDateTime = (iso) => {
  if (!iso) return { date: "—", time: "" };
  const d = new Date(iso);
  if (isNaN(d.getTime())) return { date: "—", time: "" };
  return {
    date: d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
    time: d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true }),
  };
};

const formatRelative = (iso, nowMs) => {
  if (!iso) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diffSec < 15) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
};

const formatDuration = (seconds) => {
  if (seconds === null || seconds === undefined || seconds < 0) return "—";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, "0")}s`;
  return `${s}s`;
};

const getInitials = (name = "") => {
  const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const DeviceIcon = ({ type, size = 14 }) => {
  if (type === "Mobile") return <Smartphone size={size} className="text-teal-600 flex-shrink-0" />;
  if (type === "Tablet") return <Tablet size={size} className="text-sky-600 flex-shrink-0" />;
  return <Monitor size={size} className="text-slate-500 flex-shrink-0" />;
};

function PresenceBadge({ presence, logoutReason }) {
  if (presence === "online") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
        </span>
        Online
      </span>
    );
  }
  if (presence === "idle") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
        <span className="h-2 w-2 rounded-full bg-amber-500" />
        Idle
      </span>
    );
  }
  return (
    <div className="inline-flex flex-col items-start">
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
        <span className="h-2 w-2 rounded-full bg-slate-400" />
        Logged Out
      </span>
      {logoutReason === "expired" && (
        <span className="text-[10px] text-slate-400 font-medium pl-1 mt-0.5">Session timed out</span>
      )}
    </div>
  );
}

export default function LiveMonitoringPage() {
  const { isGhost } = useApp();

  // Stealth guard: non-ghost accounts are silently redirected to dashboard
  if (!isGhost) {
    return <Navigate to="/dashboard" replace />;
  }

  return <LiveMonitoringDashboard />;
}

function LiveMonitoringDashboard() {
  const { loggedInUser } = useApp();

  const [sessions, setSessions] = useState([]);
  const [activeSessions, setActiveSessions] = useState([]);
  const [summary, setSummary] = useState({
    onlineNow: 0,
    idleNow: 0,
    activeTotal: 0,
    loginsToday: 0,
    uniqueUsersToday: 0,
    logoutsToday: 0,
    avgDurationSeconds: 0,
    distinctLocations: 0,
    topLocation: "No data yet",
    totalSessions: 0,
  });
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    pageSize: 25,
    totalItems: 0,
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Filter states
  const [statusFilter, setStatusFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [selectedSession, setSelectedSession] = useState(null);
  const abortRef = useRef(null);

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  // 1-second live duration ticker for active sessions
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const fetchMonitoringData = useCallback(
    async ({ silent = false } = {}) => {
      const token = loggedInUser?.token;
      if (!token) return;

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      if (!silent) setRefreshing(true);

      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(pageSize),
          status: statusFilter,
          role: roleFilter,
        });
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (fromDate) params.set("fromDate", fromDate);
        if (toDate) params.set("toDate", toDate);

        const res = await fetch(`${API_BASE_URL}/monitoring/sessions?${params.toString()}`, {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.message || `Server returned ${res.status}`);
        }

        const json = await res.json();
        setSessions(Array.isArray(json.data) ? json.data : []);
        setActiveSessions(Array.isArray(json.activeSessions) ? json.activeSessions : []);
        if (json.summary) setSummary(json.summary);
        if (json.pagination) setPagination(json.pagination);
        setLastSyncedAt(new Date());
        setError("");
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message || "Unable to load live monitoring telemetry.");
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loggedInUser?.token, page, pageSize, statusFilter, roleFilter, debouncedSearch, fromDate, toDate]
  );

  // Initial & filter-driven fetch
  useEffect(() => {
    fetchMonitoringData();
  }, [fetchMonitoringData]);

  // Auto-refresh polling every 10 seconds when enabled
  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchMonitoringData({ silent: true });
      }
    }, 10000);
    return () => clearInterval(id);
  }, [autoRefresh, fetchMonitoringData]);

  const computeLiveDuration = (s) => {
    if (s.status === "online" && !s.logoutAt && s.loginAt) {
      return Math.max(0, Math.floor((nowMs - new Date(s.loginAt).getTime()) / 1000));
    }
    return s.effectiveDurationSeconds ?? s.durationSeconds ?? 0;
  };

  const hasActiveFilters =
    statusFilter !== "all" ||
    roleFilter !== "all" ||
    Boolean(searchInput.trim()) ||
    Boolean(fromDate) ||
    Boolean(toDate);

  const handleResetFilters = () => {
    setStatusFilter("all");
    setRoleFilter("all");
    setSearchInput("");
    setDebouncedSearch("");
    setFromDate("");
    setToDate("");
    setPage(1);
  };

  const handleExportCSV = () => {
    if (sessions.length === 0) return;
    const headers = [
      "Name",
      "Username",
      "Email",
      "Role",
      "Department",
      "Status",
      "Location",
      "IP Address",
      "ISP",
      "Login Time",
      "Logout Time",
      "Logout Reason",
      "Duration",
      "Browser",
      "OS",
      "Device",
    ];
    const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const rows = sessions.map((s) => [
      escapeCsv(s.name),
      escapeCsv(s.username),
      escapeCsv(s.email),
      escapeCsv(ROLE_LABELS[s.role] || s.role),
      escapeCsv(s.department),
      escapeCsv(s.presence === "online" ? "Online" : s.presence === "idle" ? "Idle" : "Logged Out"),
      escapeCsv(s.location?.formatted || "Unknown Location"),
      escapeCsv(s.ipAddress),
      escapeCsv(s.location?.isp || ""),
      escapeCsv(s.loginAt ? new Date(s.loginAt).toISOString() : ""),
      escapeCsv(s.logoutAt ? new Date(s.logoutAt).toISOString() : "Active"),
      escapeCsv(s.logoutReason || (s.logoutAt ? "manual" : "active")),
      escapeCsv(formatDuration(computeLiveDuration(s))),
      escapeCsv(s.browser),
      escapeCsv(s.os),
      escapeCsv(s.deviceType),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `IFRS_Live_Monitoring_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      {/* ── Executive Command Header Banner ── */}
      <div
        className="relative overflow-hidden rounded-3xl shadow-lg border border-slate-800/40"
        style={{ background: "linear-gradient(135deg, #02132B 0%, #053A52 52%, #007A87 100%)" }}
      >
        <div
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            backgroundImage:
              "radial-gradient(circle at 12% 30%, #10B981 0%, transparent 38%), radial-gradient(circle at 88% 75%, #38BDF8 0%, transparent 42%)",
          }}
        />
        <div className="relative z-10 p-6 md:p-7 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-extrabold tracking-widest uppercase border ${
                  autoRefresh
                    ? "bg-emerald-400/15 text-emerald-200 border-emerald-300/35"
                    : "bg-amber-400/15 text-amber-200 border-amber-300/35"
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    autoRefresh ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
                  }`}
                />
                {autoRefresh ? "Live Telemetry Active" : "Auto-Refresh Paused"}
              </span>
              <span className="text-[11px] text-teal-100/75 font-medium">
                {lastSyncedAt
                  ? `Last synced ${lastSyncedAt.toLocaleTimeString("en-GB", { hour12: true })}`
                  : "Connecting to telemetry stream..."}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
              <Activity size={26} className="text-emerald-300 flex-shrink-0" />
              <span>Live Monitoring</span>
            </h1>
            <p className="text-xs sm:text-sm text-teal-100/80 max-w-2xl leading-relaxed">
              Real-time staff session intelligence — monitor active logins, geographic locations, login timestamps, and logout activity across the portal.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border backdrop-blur-sm transition-all cursor-pointer ${
                autoRefresh
                  ? "bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 border-emerald-300/35"
                  : "bg-white/10 hover:bg-white/20 text-white border-white/20"
              }`}
              title={autoRefresh ? "Pause 10s auto-refresh" : "Resume 10s auto-refresh"}
            >
              {autoRefresh ? <Pause size={14} /> : <Play size={14} />}
              <span>{autoRefresh ? "Live 10s" : "Paused"}</span>
            </button>

            <button
              type="button"
              onClick={() => fetchMonitoringData()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/20 backdrop-blur-sm transition-all cursor-pointer disabled:opacity-60"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              disabled={sessions.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-extrabold shadow-md transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-3">
          <span>Telemetry connection notice: {error}</span>
          <button
            type="button"
            onClick={() => fetchMonitoringData()}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* ── 4 Real-Time Telemetry KPI Cards ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Active Now */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Active Now</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center">
              <Wifi size={17} />
            </div>
          </div>
          <div className="flex items-baseline gap-2.5">
            <h3 className="text-3xl font-black text-slate-900">{summary.activeTotal}</h3>
            {summary.onlineNow > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {summary.onlineNow} live
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-2 font-medium">
            {summary.onlineNow} active · {summary.idleNow} idle
          </p>
        </div>

        {/* Logins Today */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Logins Today</span>
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 border border-teal-100 flex items-center justify-center">
              <LogIn size={17} />
            </div>
          </div>
          <h3 className="text-3xl font-black text-slate-900">{summary.loginsToday}</h3>
          <p className="text-xs text-slate-500 mt-2 font-medium">
            <span className="font-bold text-teal-700">{summary.uniqueUsersToday}</span> unique staff today · {summary.totalSessions} total logged
          </p>
        </div>

        {/* Logged Out Today */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Logouts Today</span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 border border-sky-100 flex items-center justify-center">
              <LogOut size={17} />
            </div>
          </div>
          <h3 className="text-3xl font-black text-slate-900">{summary.logoutsToday}</h3>
          <p className="text-xs text-slate-500 mt-2 font-medium">
            Avg session duration:{" "}
            <span className="font-bold text-slate-800">
              {summary.avgDurationSeconds > 0 ? formatDuration(summary.avgDurationSeconds) : "—"}
            </span>
          </p>
        </div>

        {/* Distinct Locations */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Locations Tracked</span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
              <Globe size={17} />
            </div>
          </div>
          <h3 className="text-3xl font-black text-slate-900">{summary.distinctLocations}</h3>
          <p className="text-xs text-slate-500 mt-2 font-medium truncate" title={summary.topLocation}>
            Top: <span className="font-bold text-slate-800">{summary.topLocation}</span>
          </p>
        </div>
      </div>

      {/* ── Active Sessions Now (Live Presence Panel) ── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>
            <h2 className="text-sm font-bold text-slate-900">Currently Online Users</h2>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
              {activeSessions.length} active
            </span>
          </div>
          <span className="text-[11px] text-slate-500 font-medium">
            Click any session card to inspect full location &amp; device telemetry
          </span>
        </div>

        {activeSessions.length === 0 ? (
          <div className="py-8 px-6 text-center">
            <Users size={24} className="mx-auto text-slate-300 mb-2" />
            <p className="text-xs font-semibold text-slate-600">No active staff sessions at this moment</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Users will appear here automatically in real time as soon as they sign in.
            </p>
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {activeSessions.map((s) => {
              const loginFmt = formatDateTime(s.loginAt);
              const liveSecs = computeLiveDuration(s);
              return (
                <div
                  key={s.sessionId || s._id}
                  onClick={() => setSelectedSession(s)}
                  className="p-4 rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50/80 hover:border-teal-300 hover:shadow-md transition-all cursor-pointer group"
                >
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative flex-shrink-0">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#007A87] to-[#031B38] text-white font-bold text-xs flex items-center justify-center shadow-sm">
                          {getInitials(s.name || s.username)}
                        </div>
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-white ${
                            s.presence === "online" ? "bg-emerald-500" : "bg-amber-400"
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900 truncate group-hover:text-teal-800 transition-colors">
                          {s.name}
                        </p>
                        <p className="text-[11px] text-slate-500 font-medium truncate">
                          @{s.username} ·{" "}
                          <span className="font-semibold text-slate-700">
                            {ROLE_LABELS[s.role] || s.role}
                          </span>
                        </p>
                      </div>
                    </div>
                    <PresenceBadge presence={s.presence} />
                  </div>

                  <div className="space-y-1.5 text-[11px] bg-white rounded-xl p-2.5 border border-slate-100">
                    <div className="flex items-center gap-1.5 text-slate-700">
                      <MapPin size={13} className="text-teal-600 flex-shrink-0" />
                      <span className="font-semibold truncate" title={s.location?.formatted}>
                        {s.location?.formatted || "Unknown Location"}
                      </span>
                      {s.location?.countryCode && (
                        <span className="ml-auto text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {s.location.countryCode}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-slate-500 pt-1 border-t border-slate-100">
                      <span className="inline-flex items-center gap-1">
                        <LogIn size={12} className="text-emerald-600" />
                        <span>{loginFmt.time}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-100">
                        <Timer size={11} />
                        {formatDuration(liveSecs)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between text-[10px] text-slate-400 font-medium">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <DeviceIcon type={s.deviceType} size={12} />
                      <span className="truncate">{s.browser} · {s.os}</span>
                    </span>
                    <span className="font-mono text-slate-500 flex items-center gap-0.5 flex-shrink-0">
                      {s.ipAddress}
                      <ChevronRight size={12} className="text-slate-300 group-hover:text-teal-600 transition-colors" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Filter & Search Bar ── */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Status Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { key: "all", label: "All Sessions" },
              { key: "online", label: "Online" },
              { key: "idle", label: "Idle" },
              { key: "offline", label: "Logged Out" },
            ].map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => { setStatusFilter(tab.key); setPage(1); }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    active
                      ? "bg-[#007A87] text-white border-[#007A87] shadow-xs"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Search input */}
          <div className="flex items-center rounded-xl border border-slate-200 px-3.5 py-2 bg-slate-50 focus-within:bg-white focus-within:border-teal-500 w-full lg:w-80 transition-colors">
            <Search size={15} className="text-slate-400 flex-shrink-0" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search user, city, country, IP, browser..."
              className="ml-2 text-xs outline-none w-full bg-transparent text-slate-800 font-medium"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                className="p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Secondary row: Role + Date Range */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={roleFilter}
              onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-teal-500 focus:bg-white cursor-pointer"
              aria-label="Filter by role"
            >
              <option value="all">All Roles</option>
              {ROLES.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>

            <label className="inline-flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 focus-within:border-teal-500 focus-within:bg-white">
              <Calendar size={13} className="text-teal-600 flex-shrink-0" />
              <span className="text-[10px] font-bold uppercase text-slate-500">From</span>
              <input
                type="date"
                value={fromDate}
                max={toDate || undefined}
                onChange={(e) => { setFromDate(e.target.value); setPage(1); }}
                className="text-xs font-semibold text-slate-800 bg-transparent outline-none cursor-pointer"
              />
            </label>

            <label className="inline-flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 focus-within:border-teal-500 focus-within:bg-white">
              <span className="text-[10px] font-bold uppercase text-slate-500">To</span>
              <input
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) => { setToDate(e.target.value); setPage(1); }}
                className="text-xs font-semibold text-slate-800 bg-transparent outline-none cursor-pointer"
              />
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
              >
                <X size={13} />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div className="text-[11px] font-semibold text-slate-500">
            Showing <strong className="text-slate-900">{pagination.totalItems}</strong> session record{pagination.totalItems !== 1 ? "s" : ""}
          </div>
        </div>
      </div>

      {/* ── Session Activity Log Table ── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Clock size={15} className="text-teal-600" />
            <span>Authentication &amp; Session Audit Log</span>
          </h2>
          <span className="text-[11px] text-slate-500 font-medium hidden sm:inline">
            Chronological record of every user login, location, and logout time
          </span>
        </div>

        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 border-3 border-teal-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-slate-500 font-medium">Loading live monitoring telemetry…</p>
          </div>
        ) : sessions.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <Activity size={28} className="mx-auto text-slate-300 mb-2.5" />
            <p className="text-sm font-bold text-slate-800">
              {hasActiveFilters ? "No matching sessions found" : "No session logs recorded yet"}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {hasActiveFilters
                ? "Try adjusting your search query, status filter, role, or date range."
                : "As staff members log in and out of IFRS, every login time, location, and logout time will stream here."}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {sessions.map((s) => {
                const loginFmt = formatDateTime(s.loginAt);
                const logoutFmt = formatDateTime(s.logoutAt);
                const dur = computeLiveDuration(s);
                return (
                  <div
                    key={s.sessionId || s._id}
                    onClick={() => setSelectedSession(s)}
                    className="p-4 hover:bg-teal-50/40 cursor-pointer space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900 truncate">{s.name}</p>
                        <p className="text-[11px] text-slate-500">
                          @{s.username} · {ROLE_LABELS[s.role] || s.role}
                        </p>
                      </div>
                      <PresenceBadge presence={s.presence} logoutReason={s.logoutReason} />
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-slate-700">
                      <MapPin size={13} className="text-teal-600 flex-shrink-0" />
                      <span className="font-semibold truncate">{s.location?.formatted || "Unknown Location"}</span>
                      <span className="ml-auto font-mono text-[10px] text-slate-500">{s.ipAddress}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                      <div>
                        <p className="text-[10px] uppercase font-bold text-slate-400">Login Time</p>
                        <p className="font-bold text-slate-800">{loginFmt.date}</p>
                        <p className="text-slate-600">{loginFmt.time}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-slate-400">Logout Time</p>
                        {s.logoutAt ? (
                          <>
                            <p className="font-bold text-slate-800">{logoutFmt.date}</p>
                            <p className="text-slate-600">{logoutFmt.time}</p>
                          </>
                        ) : (
                          <p className="font-bold text-emerald-700 mt-0.5">Still Active</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <DeviceIcon type={s.deviceType} size={12} />
                        {s.browser} · {s.os}
                      </span>
                      <span className="font-mono font-bold text-slate-800">{formatDuration(dur)}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 uppercase text-[10px] tracking-wider">
                    <th className="text-left px-4 py-3.5">User</th>
                    <th className="text-left px-4 py-3.5">Status</th>
                    <th className="text-left px-4 py-3.5">Location &amp; IP</th>
                    <th className="text-left px-4 py-3.5">Login Time</th>
                    <th className="text-left px-4 py-3.5">Logout Time</th>
                    <th className="text-left px-4 py-3.5">Duration</th>
                    <th className="text-left px-4 py-3.5">Device / Browser</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessions.map((s) => {
                    const loginFmt = formatDateTime(s.loginAt);
                    const logoutFmt = formatDateTime(s.logoutAt);
                    const dur = computeLiveDuration(s);
                    const roleClass = ROLE_BADGE_STYLES[s.role] || ROLE_BADGE_STYLES.user;

                    return (
                      <tr
                        key={s.sessionId || s._id}
                        onClick={() => setSelectedSession(s)}
                        className="hover:bg-teal-50/40 transition-colors cursor-pointer group"
                        title="Click to inspect full session details"
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#007A87] to-[#031B38] text-white font-bold text-[11px] flex items-center justify-center flex-shrink-0 shadow-2xs">
                              {getInitials(s.name || s.username)}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 group-hover:text-teal-900 transition-colors">
                                {s.name}
                              </p>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[11px] text-slate-500 font-mono">@{s.username}</span>
                                <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold border ${roleClass}`}>
                                  {ROLE_LABELS[s.role] || s.role}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <PresenceBadge presence={s.presence} logoutReason={s.logoutReason} />
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="flex items-start gap-2">
                            <MapPin size={14} className="text-teal-600 mt-0.5 flex-shrink-0" />
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-slate-800">
                                  {s.location?.formatted || "Unknown Location"}
                                </span>
                                {s.location?.countryCode && (
                                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                    {s.location.countryCode}
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                {s.ipAddress}
                                {s.location?.isp ? ` · ${s.location.isp}` : ""}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <p className="font-bold text-slate-900">{loginFmt.date}</p>
                          <p className="text-[11px] text-slate-600 font-medium">
                            {loginFmt.time}{" "}
                            <span className="text-slate-400">({formatRelative(s.loginAt, nowMs)})</span>
                          </p>
                        </td>

                        <td className="px-4 py-3.5">
                          {s.logoutAt ? (
                            <div>
                              <p className="font-bold text-slate-900">{logoutFmt.date}</p>
                              <p className="text-[11px] text-slate-600 font-medium">{logoutFmt.time}</p>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              Active Session
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <span
                            className={`font-mono font-bold px-2.5 py-1 rounded-lg text-[11px] border inline-block ${
                              !s.logoutAt
                                ? "bg-teal-50 text-teal-800 border-teal-200"
                                : "bg-slate-50 text-slate-700 border-slate-200"
                            }`}
                          >
                            {formatDuration(dur)}
                          </span>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <DeviceIcon type={s.deviceType} size={14} />
                            <div>
                              <p className="font-semibold text-slate-800">{s.browser}</p>
                              <p className="text-[10px] text-slate-500">{s.os} · {s.deviceType}</p>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <Pagination
              page={page}
              setPage={setPage}
              totalItems={pagination.totalItems}
              pageSize={pageSize}
              setPageSize={setPageSize}
            />
          </>
        )}
      </div>

      {/* ── Session Telemetry Inspector Modal ── */}
      {selectedSession &&
        createPortal(
          <div
            className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto animate-fade-in"
            onClick={() => setSelectedSession(null)}
          >
            <div
              className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden animate-scale-in my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div
                className="px-6 py-5 text-white flex items-center justify-between"
                style={{ background: "linear-gradient(135deg, #02132B 0%, #054D66 60%, #007A87 100%)" }}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center font-extrabold text-sm flex-shrink-0">
                    {getInitials(selectedSession.name || selectedSession.username)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-extrabold text-base truncate">{selectedSession.name}</h3>
                      <PresenceBadge
                        presence={selectedSession.presence}
                        logoutReason={selectedSession.logoutReason}
                      />
                    </div>
                    <p className="text-xs text-teal-100/85 font-mono mt-0.5">
                      @{selectedSession.username} · {ROLE_LABELS[selectedSession.role] || selectedSession.role}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSession(null)}
                  className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
                {/* Identity Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                      <Mail size={11} /> Email
                    </p>
                    <p className="text-xs font-bold text-slate-800 mt-1 truncate" title={selectedSession.email}>
                      {selectedSession.email || "—"}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                      <Building size={11} /> Department
                    </p>
                    <p className="text-xs font-bold text-slate-800 mt-1 truncate">
                      {selectedSession.department || "Operations"}
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                      <ShieldCheck size={11} /> Access Role
                    </p>
                    <p className="text-xs font-bold text-slate-800 mt-1">
                      {ROLE_LABELS[selectedSession.role] || selectedSession.role}
                    </p>
                  </div>
                </div>

                {/* Session Timeline */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <h4 className="text-[11px] font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Clock size={13} className="text-teal-600" /> Session Timeline
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3 rounded-xl bg-white border border-slate-200">
                      <p className="text-[10px] font-bold text-emerald-700 uppercase">Login Time</p>
                      <p className="text-xs font-extrabold text-slate-900 mt-1">
                        {formatDateTime(selectedSession.loginAt).date}
                      </p>
                      <p className="text-[11px] text-slate-600 font-medium">
                        {formatDateTime(selectedSession.loginAt).time}
                      </p>
                    </div>

                    <div className="p-3 rounded-xl bg-white border border-slate-200">
                      <p className="text-[10px] font-bold text-sky-700 uppercase">Last Activity</p>
                      <p className="text-xs font-extrabold text-slate-900 mt-1">
                        {formatDateTime(selectedSession.lastSeenAt).date}
                      </p>
                      <p className="text-[11px] text-slate-600 font-medium">
                        {formatDateTime(selectedSession.lastSeenAt).time}
                      </p>
                    </div>

                    <div className="p-3 rounded-xl bg-white border border-slate-200">
                      <p className="text-[10px] font-bold text-rose-700 uppercase">Logout Time</p>
                      {selectedSession.logoutAt ? (
                        <>
                          <p className="text-xs font-extrabold text-slate-900 mt-1">
                            {formatDateTime(selectedSession.logoutAt).date}
                          </p>
                          <p className="text-[11px] text-slate-600 font-medium">
                            {formatDateTime(selectedSession.logoutAt).time}
                          </p>
                        </>
                      ) : (
                        <p className="text-xs font-extrabold text-emerald-700 mt-1">Currently Active</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200/80">
                    <span className="text-slate-500 font-medium">
                      Total Duration:{" "}
                      <strong className="font-mono text-slate-900">
                        {formatDuration(computeLiveDuration(selectedSession))}
                      </strong>
                    </span>
                    <span className="text-slate-500 font-medium">
                      End Type:{" "}
                      <strong className="text-slate-800 capitalize">
                        {selectedSession.logoutReason === "expired"
                          ? "Auto-Expired (Inactivity)"
                          : selectedSession.logoutReason === "manual"
                          ? "Manual Sign-Out"
                          : "Live Session"}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Geolocation Intelligence */}
                <div className="p-4 rounded-2xl bg-teal-50/60 border border-teal-200/80 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h4 className="text-[11px] font-extrabold text-teal-900 uppercase tracking-wider flex items-center gap-1.5">
                      <MapPin size={13} className="text-teal-700" /> Geolocation &amp; Network
                    </h4>
                    {selectedSession.location?.lat !== null &&
                      selectedSession.location?.lat !== undefined &&
                      selectedSession.location?.lon !== null &&
                      selectedSession.location?.lon !== undefined && (
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${selectedSession.location.lat}&mlon=${selectedSession.location.lon}#map=12/${selectedSession.location.lat}/${selectedSession.location.lon}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold transition-colors"
                        >
                          <span>View on Map</span>
                          <ExternalLink size={11} />
                        </a>
                      )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-white border border-teal-100 col-span-2 sm:col-span-3">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Resolved Location</p>
                      <p className="font-extrabold text-slate-900 mt-0.5">
                        {selectedSession.location?.formatted || "Unknown Location"}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-teal-100">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">IP Address</p>
                      <p className="font-mono font-bold text-slate-800 mt-0.5">{selectedSession.ipAddress || "—"}</p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-teal-100">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">ISP / Network</p>
                      <p className="font-semibold text-slate-800 mt-0.5 truncate" title={selectedSession.location?.isp}>
                        {selectedSession.location?.isp || "—"}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-teal-100">
                      <p className="text-[10px] font-bold text-slate-400 uppercase">Timezone</p>
                      <p className="font-semibold text-slate-800 mt-0.5 truncate">
                        {selectedSession.location?.timezone || "—"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Client / Device Metadata */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <h4 className="text-[11px] font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Cpu size={13} className="text-slate-600" /> Client Environment
                  </h4>
                  <div className="flex items-center gap-3 flex-wrap text-xs font-semibold text-slate-800">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                      <DeviceIcon type={selectedSession.deviceType} size={13} />
                      {selectedSession.deviceType}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                      {selectedSession.browser}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
                      {selectedSession.os}
                    </span>
                  </div>
                  {selectedSession.userAgent && (
                    <p className="text-[10px] font-mono text-slate-400 break-all pt-1">
                      {selectedSession.userAgent}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
