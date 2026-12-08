import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Download,
  Eye,
  EyeOff,
  Factory,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Waves,
  Wifi,
  X,
} from "lucide-react";
import { io, type Socket } from "socket.io-client";
import { Metric } from "./components/Badges";
import { StationRow } from "./components/StationRow";
import {
  downloadCsv,
  formatRelative,
  type AlertItem,
  type Fleet,
  type Page,
  type Station,
  type User,
} from "./types";

const TelemetryChart = lazy(() =>
  import("./components/TelemetryChart").then((mod) => ({ default: mod.TelemetryChart }))
);
const HelpDialog = lazy(() => import("./components/HelpDialog"));
const MapPage = lazy(() => import("./components/MapView"));
const AnalyticsPage = lazy(() =>
  import("./components/OperationsViews").then((mod) => ({ default: mod.AnalyticsPage }))
);
const AlertsPage = lazy(() =>
  import("./components/OperationsViews").then((mod) => ({ default: mod.AlertsPage }))
);
const AdminPage = lazy(() =>
  import("./components/OperationsViews").then((mod) => ({ default: mod.AdminPage }))
);
const StationDetail = lazy(() =>
  import("./components/StationViews").then((mod) => ({ default: mod.StationDetail }))
);
const StationDialog = lazy(() =>
  import("./components/StationViews").then((mod) => ({ default: mod.StationDialog }))
);

const API = import.meta.env.VITE_API_URL || "http://localhost:4100";
const WORKSPACE_NAME = import.meta.env.VITE_WORKSPACE_NAME || "Central Fleet";

const NAV_LINKS: { label: Page; icon: typeof LayoutDashboard }[] = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Stations", icon: Factory },
  { label: "Map", icon: Map },
  { label: "Analytics", icon: Activity },
  { label: "Alerts", icon: Bell },
  { label: "Administration", icon: Settings2 },
];

type StationFilter = "All stations" | "Online" | "Needs attention" | "Active only";

function readSession() {
  try {
    return JSON.parse(localStorage.getItem("master-session") || "null") as { token: string; user: User } | null;
  } catch {
    return null;
  }
}

function App() {
  const [session, setSession] = useState(readSession);
  const [page, setPage] = useState<Page>("Overview");
  const [fleet, setFleet] = useState<Fleet | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [range, setRange] = useState("24h");
  const [chartMetric, setChartMetric] = useState<"gas" | "temperature">("gas");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StationFilter>("All stations");
  const [tablePage, setTablePage] = useState(1);
  const [notice, setNotice] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [selected, setSelected] = useState<Station | null>(null);
  const [mapFocusStationId, setMapFocusStationId] = useState<string | null>(null);
  const [chartData, setChartData] = useState<{ time: string; gas: number; temperature: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [serviceState, setServiceState] = useState<{ database: string; mqtt: string } | null>(null);
  const menuToggleRef = useRef<HTMLButtonElement | null>(null);
  const sidebarCloseRef = useRef<HTMLButtonElement | null>(null);
  const needsAnalytics = !selected && (page === "Overview" || page === "Analytics");

  const api = useCallback(
    async (path: string, init: RequestInit = {}) => {
      if (!session) throw new Error("Sign in to continue.");
      const response = await fetch(`${API}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.token}`,
          ...init.headers,
        },
      });
      const body = await response.json().catch(() => ({}));
      if (response.status === 401) {
        localStorage.removeItem("master-session");
        setSession(null);
        throw new Error("Your session has expired. Sign in again.");
      }
      if (!response.ok) throw new Error(body.error || "The request could not be completed.");
      return body;
    },
    [session]
  );

  const refresh = useCallback(async () => {
    if (!session) return;
    setRefreshing(true);
    try {
      const [nextFleet, nextAlerts, health, analytics] = await Promise.all([
        api("/api/fleet"),
        api("/api/alerts?status=open"),
        api("/api/health"),
        needsAnalytics ? api(`/api/analytics/overview?range=${range}`) : Promise.resolve(null),
      ]);
      setFleet(nextFleet);
      setAlerts(nextAlerts.items || []);
      setServiceState({ database: health.database, mqtt: health.mqtt });
      setLastSyncedAt(new Date().toISOString());
      if (analytics) {
        setChartData(
          (analytics.buckets || []).map((entry: { _id: string; gas: number; temperature: number }) => ({
            time: new Date(entry._id).toLocaleString([], {
              month: "short",
              day: "numeric",
              hour: range === "24h" ? "numeric" : undefined,
            }),
            gas: Math.round(entry.gas),
            temperature: Number(entry.temperature.toFixed(1)),
          }))
        );
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to refresh fleet data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [api, needsAnalytics, range, session]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!session) return;
    let debounceTimer: number | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void refresh();
      }, 250);
    };
    const socket: Socket = io(API, { auth: { token: session.token }, transports: ["websocket"] });
    socket.on("connect", () => setNotice(""));
    socket.on("fleet:updated", scheduleRefresh);
    socket.on("alerts:updated", scheduleRefresh);
    socket.on("connect_error", () =>
      setNotice("Live updates are reconnecting. Showing the latest saved data.")
    );
    const timer = window.setInterval(() => void refresh(), 30000);
    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      window.clearInterval(timer);
      socket.disconnect();
    };
  }, [session, refresh]);

  useEffect(() => {
    if (!mobileNav) return;
    sidebarCloseRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileNav(false);
        menuToggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNav]);

  const filteredStations = useMemo(
    () =>
      (fleet?.stations || [])
        .filter((station) =>
          `${station.name} ${station.stationId} ${station.site || ""}`
            .toLowerCase()
            .includes(search.toLowerCase())
        )
        .filter((station) => {
          if (filter === "All stations") return true;
          if (filter === "Online") return station.operationalState === "Online";
          if (filter === "Needs attention") {
            return (
              station.dataFreshness === "stale" ||
              station.dataFreshness === "no-data" ||
              station.operationalState === "Offline" ||
              station.operationalState === "Maintenance"
            );
          }
          return station.active;
        }),
    [fleet, filter, search]
  );

  useEffect(() => {
    setTablePage(1);
  }, [search, filter, page]);

  const pageSize = page === "Overview" ? 7 : 15;
  const totalPages = Math.max(1, Math.ceil(filteredStations.length / pageSize));
  const currentTablePage = Math.min(tablePage, totalPages);
  const pagedStations = useMemo(
    () => filteredStations.slice((currentTablePage - 1) * pageSize, currentTablePage * pageSize),
    [filteredStations, currentTablePage, pageSize]
  );

  const liveSelected = useMemo(
    () =>
      selected
        ? fleet?.stations.find((item) => item.stationId === selected.stationId) || selected
        : null,
    [fleet, selected]
  );

  const signOut = () => {
    localStorage.removeItem("master-session");
    setSession(null);
    setFleet(null);
    setSelected(null);
  };

  if (!session) {
    return (
      <Login
        onLogin={(value) => {
          setSession(value);
          localStorage.setItem("master-session", JSON.stringify(value));
          setLoading(true);
        }}
      />
    );
  }

  const mqttLabel =
    serviceState?.mqtt === "connected"
      ? "Connected"
      : serviceState?.mqtt === "disabled"
        ? "Not configured"
        : serviceState?.mqtt === "connecting"
          ? "Connecting"
          : "Unavailable";

  const systemStatusText =
    serviceState?.database === "connected"
      ? serviceState.mqtt === "connected"
        ? "Services connected"
        : serviceState.mqtt === "disabled"
          ? "MQTT not configured"
          : "MQTT unavailable"
      : "Service status unknown";

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`} aria-label="Primary navigation">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <Waves size={19} strokeWidth={2.4} />
          </div>
          <div>
            <strong>airgrid</strong>
            <span>MASTER CONTROL</span>
          </div>
          <button
            ref={sidebarCloseRef}
            type="button"
            className="icon-btn nav-close"
            onClick={() => {
              setMobileNav(false);
              menuToggleRef.current?.focus();
            }}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <div className="workspace-badge">
          <span className="workspace-avatar" aria-hidden="true">
            {WORKSPACE_NAME.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <strong>{WORKSPACE_NAME}</strong>
            <span>Operations Control</span>
          </div>
        </div>

        <div className="nav-label">MONITORING</div>
        <nav className="nav-list" aria-label="Workspace sections">
          {NAV_LINKS.map(({ label, icon: Icon }) => {
            const isCurrent = page === label && !selected;
            return (
              <button
                key={label}
                type="button"
                aria-current={isCurrent ? "page" : undefined}
                onClick={() => {
                  setPage(label);
                  setSelected(null);
                  setMobileNav(false);
                }}
                className={`nav-item ${isCurrent ? "nav-active" : ""}`}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{label}</span>
                {label === "Alerts" && alerts.length > 0 && <em>{alerts.length}</em>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="ingest-card">
            <div className="ingest-top">
              <span className={`pulse-dot ${serviceState?.mqtt === "connected" ? "" : "pulse-idle"}`} />
              Cloud ingestion
            </div>
            <strong>{mqttLabel}</strong>
            <span>Database {serviceState?.database === "connected" ? "connected" : "unavailable"}</span>
          </div>

          <button type="button" className="nav-item help-link" onClick={() => setHelpOpen(true)}>
            <CircleHelp size={17} />
            <span>Protocol & status guide</span>
          </button>

          <div className="account-row">
            <div className="user-avatar">{session.user.name.slice(0, 1).toUpperCase()}</div>
            <div className="account-copy">
              <strong>{session.user.name}</strong>
              <span>{session.user.role}</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={signOut}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {mobileNav && (
        <button
          type="button"
          aria-label="Close menu overlay"
          className="nav-scrim"
          onClick={() => setMobileNav(false)}
        />
      )}

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              ref={menuToggleRef}
              type="button"
              className="icon-btn menu-toggle"
              aria-expanded={mobileNav}
              onClick={() => setMobileNav(true)}
              aria-label="Open navigation"
            >
              <Menu size={19} />
            </button>
            <button
              type="button"
              className="breadcrumb-root"
              onClick={() => {
                setPage("Overview");
                setSelected(null);
              }}
            >
              Airgrid
            </button>
            <ChevronRight size={14} />
            {liveSelected ? (
              <>
                <button
                  type="button"
                  className="breadcrumb-root"
                  onClick={() => setSelected(null)}
                >
                  {page}
                </button>
                <ChevronRight size={14} />
                <strong>{liveSelected.name}</strong>
              </>
            ) : (
              <strong>{page}</strong>
            )}
          </div>

          <div className="topbar-actions">
            {lastSyncedAt && <span className="sync-time">Synced {formatRelative(lastSyncedAt)}</span>}
            <div className="system-state" title={systemStatusText} aria-label={systemStatusText}>
              <span
                aria-hidden="true"
                className={`pulse-dot ${
                  serviceState?.database === "connected" && serviceState?.mqtt === "connected"
                    ? ""
                    : "pulse-idle"
                }`}
              />
              <span className="system-state-label">{systemStatusText}</span>
            </div>
            <button
              type="button"
              className="icon-btn notification-button"
              onClick={() => {
                setPage("Alerts");
                setSelected(null);
              }}
              aria-label="Open alerts"
            >
              <Bell size={18} />
              {alerts.length > 0 && <i />}
            </button>
            <div className="top-avatar" title={`${session.user.name} (${session.user.role})`}>
              {session.user.name.slice(0, 1).toUpperCase()}
            </div>
          </div>
        </header>

        <div className="page-wrap">
          {notice && (
            <div className="notice" role="status">
              <Wifi size={15} />
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice("")} aria-label="Dismiss">
                <X size={15} />
              </button>
            </div>
          )}

          <Suspense fallback={<div className="simple-empty">Loading view…</div>}>
            {liveSelected ? (
              <StationDetail
                api={api}
                station={liveSelected}
                readings={liveSelected.readings}
                onBack={() => setSelected(null)}
                onRefresh={refresh}
                onShowOnMap={(stationId) => {
                  setSelected(null);
                  setMapFocusStationId(stationId);
                  setPage("Map");
                }}
              />
            ) : page === "Overview" || page === "Stations" ? (
            <>
              <div className="page-heading">
                <div>
                  <h1>{page === "Overview" ? "Fleet overview" : "Station registry"}</h1>
                  <p>Monitor station connectivity, sensor health, and air quality across your facilities.</p>
                </div>
                <div className="heading-actions">
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={refreshing}
                    onClick={() => void refresh()}
                  >
                    <RefreshCw size={15} className={refreshing ? "spin-icon" : ""} />
                    {refreshing ? "Refreshing…" : "Refresh data"}
                  </button>
                  {session.user.role === "admin" && (
                    <button type="button" className="button button-primary" onClick={() => setDialog(true)}>
                      <Plus size={16} />
                      Add station
                    </button>
                  )}
                </div>
              </div>

              <div className="stat-row">
                <Metric
                  label="Registered stations"
                  value={loading ? "—" : fleet?.summary.total ?? 0}
                  icon={<Factory size={17} />}
                  note="Across all facilities"
                />
                <Metric
                  label="Online stations"
                  value={loading ? "—" : fleet?.summary.online ?? 0}
                  icon={<Wifi size={17} />}
                  note="Retained MQTT status / LWT"
                  tone={(fleet?.summary.online || 0) > 0 ? "green" : "neutral"}
                />
                <Metric
                  label="Needs attention"
                  value={loading ? "—" : fleet?.summary.attention ?? 0}
                  icon={<AlertTriangle size={17} />}
                  note="Stale or missing telemetry"
                  tone={(fleet?.summary.attention || 0) > 0 ? "amber" : "green"}
                />
                <Metric
                  label="Open alerts"
                  value={loading ? "—" : alerts.length}
                  icon={<Bell size={17} />}
                  note="Awaiting investigation"
                  tone={alerts.length ? "red" : "neutral"}
                />
              </div>

              {page === "Overview" && (
                <section className="chart-panel">
                  <div className="panel-head">
                    <div>
                      <h2>{chartMetric === "gas" ? "Fleet air quality" : "Fleet ambient temperature"}</h2>
                      <p>
                        {chartMetric === "gas"
                          ? "Average gas readings across reporting stations"
                          : "Average ambient temperature (°C) across reporting stations"}
                      </p>
                    </div>
                    <div className="chart-head-right">
                      <div className="segmented" role="group" aria-label="Chart metric">
                        <button
                          type="button"
                          aria-pressed={chartMetric === "gas"}
                          className={chartMetric === "gas" ? "selected" : ""}
                          onClick={() => setChartMetric("gas")}
                        >
                          Gas
                        </button>
                        <button
                          type="button"
                          aria-pressed={chartMetric === "temperature"}
                          className={chartMetric === "temperature" ? "selected" : ""}
                          onClick={() => setChartMetric("temperature")}
                        >
                          Temp °C
                        </button>
                      </div>
                      <div className="segmented" role="group" aria-label="Chart range">
                        {(
                          [
                            ["24h", "24h"],
                            ["7d", "7d"],
                            ["30d", "30d"],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            aria-pressed={range === key}
                            className={range === key ? "selected" : ""}
                            onClick={() => setRange(key)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  {chartData.length ? (
                    <Suspense fallback={<div className="chart-empty">Loading chart…</div>}>
                      <TelemetryChart
                        data={chartData}
                        metric={chartMetric}
                        gradientId="gas-fill"
                        containerClassName="chart-area"
                        margin={{ top: 12, right: 10, left: -12, bottom: 0 }}
                        minTickGap={32}
                      />
                    </Suspense>
                  ) : (
                    <div className="chart-empty">
                      <div className="chart-empty-icon">
                        <Activity size={20} />
                      </div>
                      <strong>{loading ? "Loading telemetry" : "No telemetry in this period"}</strong>
                      <span>
                        {loading
                          ? "Reading saved station data…"
                          : "Once stations report, fleet trends will appear here."}
                      </span>
                    </div>
                  )}
                </section>
              )}

              <section className="stations-panel">
                <div className="panel-head table-panel-head">
                  <div>
                    <h2>Station status</h2>
                    <p>Cloud connection, serial sensor state, latest reading, and telemetry freshness</p>
                  </div>
                  {page === "Overview" && (
                    <button type="button" className="text-link" onClick={() => setPage("Stations")}>
                      View all stations <ArrowRight size={14} />
                    </button>
                  )}
                </div>

                <div className="table-toolbar">
                  <label className="search-field">
                    <Search size={16} aria-hidden="true" />
                    <input
                      aria-label="Search stations by name, ID, or facility"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Search by name, station ID, or facility"
                    />
                  </label>

                  <div className="filter-pills" role="group" aria-label="Filter stations">
                    {(["All stations", "Online", "Needs attention", "Active only"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={filter === option}
                        className={`filter-pill ${filter === option ? "active" : ""}`}
                        onClick={() => setFilter(option)}
                      >
                        {option}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className="button button-secondary export-btn-labeled"
                    disabled={!filteredStations.length}
                    title="Export station list"
                    onClick={() =>
                      downloadCsv(
                        "station-fleet.csv",
                        [
                          "Station ID",
                          "Name",
                          "Facility",
                          "Cloud State",
                          "Serial State",
                          "Gas",
                          "Temperature °C",
                          "Quality",
                          "Last telemetry",
                          "Data freshness",
                        ],
                        filteredStations.map((s) => [
                          s.stationId,
                          s.name,
                          s.site || "",
                          s.operationalState || "Unknown",
                          s.serialState || "Unknown",
                          s.readings?.gas ?? "",
                          s.readings?.temperature ?? "",
                          s.readings?.quality ?? "",
                          s.lastTelemetryAt || "",
                          s.dataFreshness || "no-data",
                        ])
                      )
                    }
                  >
                    <Download size={15} />
                    <span>Export</span>
                  </button>
                </div>

                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>STATION</th>
                        <th>FACILITY</th>
                        <th>CLOUD STATE</th>
                        <th>SERIAL STATE</th>
                        <th>LATEST TELEMETRY</th>
                        <th>LAST READING</th>
                        <th>DATA STATUS</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedStations.map((station) => (
                        <StationRow
                          key={station.stationId}
                          station={station}
                          onClick={() => setSelected(station)}
                        />
                      ))}
                    </tbody>
                  </table>

                  {!loading && filteredStations.length === 0 && (
                    <div className="empty-table">
                      <div className="empty-table-icon">
                        <Factory size={19} />
                      </div>
                      <strong>
                        {fleet?.stations.length ? "No stations match your filter" : "No stations registered yet"}
                      </strong>
                      <span>
                        {fleet?.stations.length
                          ? "Try another name, station ID, or filter preset."
                          : "Register a station to begin monitoring your fleet."}
                      </span>
                      {!fleet?.stations.length && session.user.role === "admin" && (
                        <button type="button" className="button button-primary" onClick={() => setDialog(true)}>
                          <Plus size={15} />
                          Register first station
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="table-foot">
                  <span>
                    Showing {filteredStations.length ? (currentTablePage - 1) * pageSize + 1 : 0}–
                    {Math.min(filteredStations.length, currentTablePage * pageSize)} of {filteredStations.length}{" "}
                    {filteredStations.length === 1 ? "station" : "stations"}
                  </span>
                  <div>
                    <button
                      type="button"
                      disabled={currentTablePage <= 1}
                      onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                      aria-label="Previous page"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <span className="current-page" aria-current="page">
                      {currentTablePage}
                    </span>
                    <button
                      type="button"
                      disabled={currentTablePage >= totalPages}
                      onClick={() => setTablePage((p) => Math.min(totalPages, p + 1))}
                      aria-label="Next page"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              </section>
            </>
          ) : page === "Map" ? (
            <MapPage
              stations={fleet?.stations || []}
              alerts={alerts}
              focusStationId={mapFocusStationId}
              onClearFocus={() => setMapFocusStationId(null)}
              onSelect={setSelected}
            />
          ) : page === "Analytics" ? (
            <AnalyticsPage
              range={range}
              setRange={setRange}
              data={chartData}
              stations={fleet?.stations || []}
              onSelectStation={setSelected}
            />
          ) : page === "Alerts" ? (
            <AlertsPage
              alerts={alerts}
              stations={fleet?.stations || []}
              userRole={session.user.role}
              api={api}
              refresh={refresh}
            />
          ) : (
            <AdminPage user={session.user} serviceState={serviceState} api={api} />
          )}
          </Suspense>
        </div>

        <footer className="footer">
          <span>Airgrid Master Control</span>
          <span>
            Timestamps shown in UTC ·{" "}
            <button
              type="button"
              onClick={() => {
                setPage("Administration");
                setSelected(null);
              }}
            >
              System settings
            </button>
          </span>
        </footer>
      </main>

      <Suspense fallback={null}>
        {dialog && (
          <StationDialog
            api={api}
            onClose={() => setDialog(false)}
            onSaved={() => {
              setDialog(false);
              void refresh();
            }}
          />
        )}

        {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
      </Suspense>
    </div>
  );
}

function Login({ onLogin }: { onLogin: (session: { token: string; user: User }) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch(`${API}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Unable to sign in.");
      onLogin(body);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to reach the server.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-brand">
        <div className="brand-mark">
          <Waves size={20} strokeWidth={2.4} />
        </div>
        <div>
          <strong>airgrid</strong>
          <span>MASTER CONTROL</span>
        </div>
      </div>

      <section className="login-box">
        <div className="login-icon">
          <ShieldCheck size={22} />
        </div>
        <h1>Sign in to your fleet</h1>
        <p>Access live station telemetry, maps, and operational alerts.</p>
        <form onSubmit={(event) => void submit(event)}>
          <label>
            Email address
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
              required
            />
          </label>
          <label>
            Password
            <div className="password-field">
              <input
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
              />
              <button
                type="button"
                className="icon-btn password-toggle"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <button className="button button-primary login-submit" disabled={submitting}>
            <span>{submitting ? "Signing in…" : "Sign in"}</span>
            <ArrowRight size={16} />
          </button>
        </form>
        <div className="login-security">
          <ShieldCheck size={14} />
          Protected by role-based access control
        </div>
      </section>

      <footer className="login-footer">Industrial air quality monitoring · Central control plane</footer>
    </main>
  );
}

export default App;
