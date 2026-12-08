import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  AlertTriangle,
  Bell,
  ChevronLeft,
  ChevronRight,
  Command,
  Factory,
  Filter,
  Gauge,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  Users,
} from "lucide-react";
import { Freshness, Metric, StatePill } from "./Badges";
import { ModalDialog } from "./Dialog";
import { TelemetryChart } from "./TelemetryChart";
import {
  formatRelative,
  formatUtcTimestamp,
  getStationTones,
  type AdminUser,
  type AlertItem,
  type AlertRule,
  type ApiCall,
  type AuditLogEntry,
  type Role,
  type Station,
  type User,
} from "../types";

export function AnalyticsPage({
  range,
  setRange,
  data,
  stations,
  onSelectStation,
}: {
  range: string;
  setRange: (value: string) => void;
  data: { time: string; gas: number; temperature: number }[];
  stations: Station[];
  onSelectStation: (station: Station) => void;
}) {
  const [metric, setMetric] = useState<"gas" | "temperature">("gas");

  const stats = useMemo(() => {
    const reporting = stations.filter((s) => s.readings).length;
    const freshCount = stations.filter((s) => s.dataFreshness === "fresh").length;
    const availability = stations.length ? `${Math.round((freshCount / stations.length) * 100)}%` : "—";
    if (!data.length) return { reporting, availability, avg: "—", peak: "—" };
    const values = data.map((d) => d[metric]);
    const avgVal = values.reduce((sum, v) => sum + v, 0) / values.length;
    const peakVal = Math.max(...values);
    return {
      reporting,
      availability,
      avg: metric === "gas" ? String(Math.round(avgVal)) : `${avgVal.toFixed(1)} °C`,
      peak: metric === "gas" ? String(Math.round(peakVal)) : `${peakVal.toFixed(1)} °C`,
    };
  }, [data, metric, stations]);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Fleet analytics</h1>
          <p>Compare reported readings and telemetry coverage across stations.</p>
        </div>
        <div className="heading-actions">
          <div className="segmented" role="group" aria-label="Analytics metric">
            <button
              type="button"
              aria-pressed={metric === "gas"}
              className={metric === "gas" ? "selected" : ""}
              onClick={() => setMetric("gas")}
            >
              Gas reading
            </button>
            <button
              type="button"
              aria-pressed={metric === "temperature"}
              className={metric === "temperature" ? "selected" : ""}
              onClick={() => setMetric("temperature")}
            >
              Temperature °C
            </button>
          </div>
          <label className="filter-select range-select">
            <Filter size={15} aria-hidden="true" />
            <select aria-label="Analytics time range" value={range} onChange={(event) => setRange(event.target.value)}>
              <option value="24h">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </select>
          </label>
        </div>
      </div>

      <div className="stat-row">
        <Metric
          label="Reporting stations"
          value={stats.reporting}
          icon={<Factory size={17} />}
          note="With saved latest reading"
        />
        <Metric
          label="Data availability"
          value={stats.availability}
          icon={<Activity size={17} />}
          note="Fresh telemetry at this time"
          tone="green"
        />
        <Metric
          label={metric === "gas" ? "Period avg gas" : "Period avg temp"}
          value={stats.avg}
          icon={<Gauge size={17} />}
          note={`Across ${data.length} time buckets`}
        />
        <Metric
          label={metric === "gas" ? "Period peak gas" : "Period peak temp"}
          value={stats.peak}
          icon={<Activity size={17} />}
          note={metric === "gas" ? "Sensor units (uncalibrated)" : "Max bucket average"}
          tone="neutral"
        />
      </div>

      <section className="chart-panel analytics-chart">
        <div className="panel-head">
          <div>
            <h2>{metric === "gas" ? "Average gas readings" : "Average ambient temperature"}</h2>
            <p>
              {metric === "gas"
                ? "Computed from persisted telemetry events · physical units are unspecified by the Edge schema"
                : "Computed from persisted telemetry events · degrees Celsius"}
            </p>
          </div>
          <span className="chart-legend">
            <i />
            Fleet average
          </span>
        </div>
        {data.length ? (
          <TelemetryChart
            data={data}
            metric={metric}
            gradientId="analytics-fill"
            containerClassName="large-chart"
            margin={{ top: 12, right: 12, left: -10, bottom: 0 }}
            tickFontSize={12}
          />
        ) : (
          <div className="chart-empty">
            <div className="chart-empty-icon">
              <Activity size={20} />
            </div>
            <strong>No saved readings for this range</strong>
            <span>Analytics will populate as valid station telemetry is stored.</span>
          </div>
        )}
      </section>

      <section className="stations-panel">
        <div className="panel-head table-panel-head">
          <div>
            <h2>Reporting coverage</h2>
            <p>Latest connectivity, freshness, and readings by station</p>
          </div>
        </div>
        {stations.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>STATION</th>
                  <th>CLOUD STATE</th>
                  <th>FRESHNESS</th>
                  <th>GAS</th>
                  <th>TEMP °C</th>
                  <th>QUALITY</th>
                  <th>LAST TELEMETRY</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {stations.map((s) => {
                  const { cloudTone, qualityTone } = getStationTones(s);
                  return (
                    <tr
                      key={s.stationId}
                      tabIndex={0}
                      onClick={() => onSelectStation(s)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onSelectStation(s);
                        }
                      }}
                    >
                      <td data-label="Station">
                        <div className="station-name">
                          <span>
                            <strong>{s.name}</strong>
                            <small>{s.stationId}</small>
                          </span>
                        </div>
                      </td>
                      <td data-label="Cloud state">
                        <StatePill label={s.operationalState || "Unknown"} tone={cloudTone} />
                      </td>
                      <td data-label="Freshness">
                        <Freshness value={s.dataFreshness} />
                      </td>
                      <td className="num-cell" data-label="Gas">
                        {s.readings ? s.readings.gas : "—"}
                      </td>
                      <td className="num-cell" data-label="Temp °C">
                        {s.readings ? `${s.readings.temperature} °C` : "—"}
                      </td>
                      <td data-label="Quality">
                        {s.readings ? (
                          <span className={`quality-chip quality-chip-${qualityTone}`}>{s.readings.quality}</span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td data-label="Last telemetry">
                        {s.lastTelemetryAt ? formatRelative(s.lastTelemetryAt) : <span className="muted">No readings</span>}
                      </td>
                      <td className="row-action-cell">
                        <button
                          type="button"
                          className="row-more"
                          aria-label={`Open ${s.name}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelectStation(s);
                          }}
                        >
                          <ChevronRight size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="simple-empty">No registered stations to compare.</div>
        )}
      </section>
    </>
  );
}

export function AlertsPage({
  alerts,
  stations,
  userRole,
  api,
  refresh,
}: {
  alerts: AlertItem[];
  stations: Station[];
  userRole: Role;
  api: ApiCall;
  refresh: () => Promise<void>;
}) {
  const [tab, setTab] = useState<"alerts" | "rules">("alerts");
  const [statusFilter, setStatusFilter] = useState<"open" | "all">("open");
  const [allAlerts, setAllAlerts] = useState<AlertItem[]>([]);
  const [loadingAll, setLoadingAll] = useState(false);

  const [note, setNote] = useState("");
  const [selectedAlert, setSelectedAlert] = useState("");
  const [busy, setBusy] = useState(false);

  const [rules, setRules] = useState<AlertRule[]>([]);
  const [rulesLoading, setRulesLoading] = useState(false);
  const [rulesError, setRulesError] = useState("");
  const [ruleDialog, setRuleDialog] = useState(false);

  const canAct = userRole === "operator" || userRole === "admin";
  const canManageRules = userRole === "admin";

  const loadRules = useCallback(async () => {
    setRulesLoading(true);
    setRulesError("");
    try {
      const response = await api("/api/alert-rules");
      setRules(response.items || []);
    } catch (reason) {
      setRulesError(reason instanceof Error ? reason.message : "Unable to load alert rules.");
    } finally {
      setRulesLoading(false);
    }
  }, [api]);

  const loadAllAlerts = useCallback(async () => {
    setLoadingAll(true);
    try {
      const response = await api("/api/alerts");
      setAllAlerts(response.items || []);
    } catch {
      /* global notice handled by caller if needed */
    } finally {
      setLoadingAll(false);
    }
  }, [api]);

  useEffect(() => {
    if (tab === "rules") void loadRules();
  }, [tab, loadRules]);

  useEffect(() => {
    if (tab === "alerts" && statusFilter === "all") void loadAllAlerts();
  }, [tab, statusFilter, loadAllAlerts]);

  async function update(id: string, status: "acknowledged" | "resolved") {
    setBusy(true);
    try {
      await api(`/api/alerts/${id}`, { method: "PATCH", body: JSON.stringify({ status, note }) });
      setNote("");
      setSelectedAlert("");
      await refresh();
      if (statusFilter === "all") await loadAllAlerts();
    } catch {
      /* global API notice is set by caller */
    } finally {
      setBusy(false);
    }
  }

  const displayedAlerts = statusFilter === "open" ? alerts : allAlerts;

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Alert center</h1>
          <p>Review operational threshold events and manage fleet alert rules.</p>
        </div>
        <div className="heading-actions">
          <div
            className="segmented"
            role="tablist"
            aria-label="Alert center sections"
            onKeyDown={(event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                setTab((current) => (current === "alerts" ? "rules" : "alerts"));
              }
            }}
          >
            <button
              type="button"
              id="tab-alerts"
              role="tab"
              aria-selected={tab === "alerts"}
              aria-controls="panel-alerts"
              tabIndex={tab === "alerts" ? 0 : -1}
              className={tab === "alerts" ? "selected" : ""}
              onClick={() => setTab("alerts")}
            >
              Events ({alerts.length} open)
            </button>
            <button
              type="button"
              id="tab-rules"
              role="tab"
              aria-selected={tab === "rules"}
              aria-controls="panel-rules"
              tabIndex={tab === "rules" ? 0 : -1}
              className={tab === "rules" ? "selected" : ""}
              onClick={() => setTab("rules")}
            >
              Alert rules
            </button>
          </div>
          {tab === "rules" && canManageRules && (
            <button type="button" className="button button-primary" onClick={() => setRuleDialog(true)}>
              <Plus size={16} />
              New rule
            </button>
          )}
        </div>
      </div>

      {tab === "alerts" ? (
        <section id="panel-alerts" role="tabpanel" aria-labelledby="tab-alerts" className="stations-panel alerts-panel">
          <div className="panel-head table-panel-head">
            <div>
              <h2>{statusFilter === "open" ? "Open alerts" : "All alert events"}</h2>
              <p>
                {statusFilter === "open"
                  ? `${alerts.length} awaiting review`
                  : `${displayedAlerts.length} recent events`}
              </p>
            </div>
            <div className="segmented" role="group" aria-label="Filter alert status">
              <button
                type="button"
                aria-pressed={statusFilter === "open"}
                className={statusFilter === "open" ? "selected" : ""}
                onClick={() => setStatusFilter("open")}
              >
                Open only
              </button>
              <button
                type="button"
                aria-pressed={statusFilter === "all"}
                className={statusFilter === "all" ? "selected" : ""}
                onClick={() => setStatusFilter("all")}
              >
                All history
              </button>
            </div>
          </div>

          {loadingAll && statusFilter === "all" ? (
            <div className="simple-empty alert-empty">
              <span>Loading alert history…</span>
            </div>
          ) : displayedAlerts.length ? (
            <div className="alert-list">
              {displayedAlerts.map((alert, index) => {
                const id = String(alert._id || index);
                const status = String(alert.status || "open");
                return (
                  <article key={id} className="alert-item">
                    <div className={`alert-symbol alert-symbol-${status}`}>
                      <AlertTriangle size={18} />
                    </div>
                    <div className="alert-copy">
                      <div className="alert-title-row">
                        <strong>{String(alert.title || alert.ruleName || "Operational alert")}</strong>
                        <span className={`alert-status-pill alert-status-${status}`}>{status}</span>
                      </div>
                      <span>
                        {String(alert.stationName || alert.stationId || "Station unavailable")} ·{" "}
                        {alert.createdAt ? formatRelative(String(alert.createdAt)) : "Time unavailable"}
                      </span>
                      <p>
                        {String(alert.message || "Review the station event and record an investigation note.")}
                      </p>
                      {selectedAlert === id && canAct && (
                        <div className="alert-note">
                          <textarea
                            value={note}
                            onChange={(event) => setNote(event.target.value)}
                            placeholder="Add an investigation note (optional)"
                          />
                          <div>
                            <button
                              type="button"
                              className="button button-secondary"
                              onClick={() => setSelectedAlert("")}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              className="button button-secondary"
                              onClick={() => void update(id, "acknowledged")}
                            >
                              Acknowledge
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              className="button button-primary"
                              onClick={() => void update(id, "resolved")}
                            >
                              Resolve
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                    {canAct && status !== "resolved" && (
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => setSelectedAlert(selectedAlert === id ? "" : id)}
                      >
                        {selectedAlert === id ? "Close" : "Investigate"}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="simple-empty alert-empty">
              <div className="alert-clear">
                <ShieldCheck size={20} />
              </div>
              <strong>No open alerts</strong>
              <span>There are no active events requiring review.</span>
            </div>
          )}
        </section>
      ) : (
        <section id="panel-rules" role="tabpanel" aria-labelledby="tab-rules" className="stations-panel">
          <div className="panel-head table-panel-head">
            <div>
              <h2>Threshold alert rules</h2>
              <p>Evaluated atomically during MQTT telemetry ingestion</p>
            </div>
          </div>
          {rulesError && <div className="form-error panel-error">{rulesError}</div>}
          {rulesLoading ? (
            <div className="simple-empty">Loading configured rules…</div>
          ) : rules.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>RULE NAME</th>
                    <th>METRIC</th>
                    <th>CONDITION</th>
                    <th>SCOPE</th>
                    <th>COOLDOWN</th>
                    <th>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.map((rule) => (
                    <tr key={rule._id} className="static-row">
                      <td data-label="Rule name">
                        <strong>{rule.name}</strong>
                      </td>
                      <td className="capitalize-cell" data-label="Metric">
                        {rule.metric}
                      </td>
                      <td className="mono-cell" data-label="Condition">
                        {rule.operator} {rule.threshold}
                      </td>
                      <td data-label="Scope">{rule.scope === "fleet" ? "All fleet stations" : rule.scope}</td>
                      <td className="num-cell" data-label="Cooldown">
                        {rule.cooldownSeconds ?? 300}s
                      </td>
                      <td data-label="Status">
                        <StatePill label={rule.active ? "Active" : "Paused"} tone={rule.active ? "green" : "gray"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-table">
              <div className="empty-table-icon">
                <Bell size={19} />
              </div>
              <strong>No alert rules configured</strong>
              <span>
                {canManageRules
                  ? "Create a threshold rule to trigger alerts automatically on incoming telemetry."
                  : "Administrators configure threshold rules for fleet monitoring."}
              </span>
              {canManageRules && (
                <button type="button" className="button button-primary" onClick={() => setRuleDialog(true)}>
                  <Plus size={15} />
                  Create first rule
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {ruleDialog && (
        <AlertRuleDialog
          api={api}
          stations={stations}
          onClose={() => setRuleDialog(false)}
          onSaved={() => {
            setRuleDialog(false);
            void loadRules();
          }}
        />
      )}
    </>
  );
}

function AlertRuleDialog({
  api,
  stations,
  onClose,
  onSaved,
}: {
  api: ApiCall;
  stations: Station[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    name: "",
    metric: "gas" as "gas" | "temperature" | "humidity",
    operator: "above" as "above" | "below",
    threshold: "",
    scope: "fleet",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const numericThreshold = Number(form.threshold);
    if (!Number.isFinite(numericThreshold)) {
      setError("Enter a valid numeric threshold.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/api/alert-rules", {
        method: "POST",
        body: JSON.stringify({
          name: form.name,
          metric: form.metric,
          operator: form.operator,
          threshold: numericThreshold,
          scope: form.scope,
        }),
      });
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to create alert rule.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalDialog
      titleId="rule-dialog-title"
      title="Create alert rule"
      subtitle="Trigger an open alert when telemetry crosses a configured threshold."
      onClose={onClose}
    >
      <form onSubmit={(event) => void submit(event)}>
        <label>
          Rule name
          <input
            required
            minLength={2}
            maxLength={100}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="High gas concentration"
          />
        </label>
        <div className="form-two">
          <label>
            Metric
            <select
              value={form.metric}
              onChange={(e) => setForm({ ...form, metric: e.target.value as "gas" | "temperature" | "humidity" })}
            >
              <option value="gas">Gas reading</option>
              <option value="temperature">Temperature (°C)</option>
              <option value="humidity">Humidity (%)</option>
            </select>
          </label>
          <label>
            Condition
            <select
              value={form.operator}
              onChange={(e) => setForm({ ...form, operator: e.target.value as "above" | "below" })}
            >
              <option value="above">Above</option>
              <option value="below">Below</option>
            </select>
          </label>
        </div>
        <div className="form-two">
          <label>
            Threshold
            <input
              required
              type="number"
              step="any"
              value={form.threshold}
              onChange={(e) => setForm({ ...form, threshold: e.target.value })}
              placeholder="e.g. 400"
            />
          </label>
          <label>
            Scope
            <select value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
              <option value="fleet">Entire fleet</option>
              {stations.map((s) => (
                <option key={s.stationId} value={s.stationId}>
                  {s.name} ({s.stationId})
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="dialog-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>
            Cancel
          </button>
          <button disabled={busy} className="button button-primary">
            {busy ? "Creating…" : "Create rule"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

export function AdminPage({
  user,
  serviceState,
  api,
}: {
  user: User;
  serviceState: { database: string; mqtt: string } | null;
  api: ApiCall;
}) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditPage, setAuditPage] = useState(1);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [userDialog, setUserDialog] = useState(false);
  const auditLimit = 12;

  const isAdmin = user.role === "admin";

  const loadAdminData = useCallback(
    async (nextAuditPage = 1) => {
      if (!isAdmin) return;
      setLoadingAdmin(true);
      setAdminError("");
      try {
        const [usersRes, auditRes] = await Promise.all([
          api("/api/admin/users?page=1&limit=50"),
          api(`/api/admin/audit?page=${nextAuditPage}&limit=${auditLimit}`),
        ]);
        setUsers(usersRes.items || []);
        setAuditLogs(auditRes.items || []);
        setAuditPage(nextAuditPage);
      } catch (reason) {
        setAdminError(reason instanceof Error ? reason.message : "Unable to load administration records.");
      } finally {
        setLoadingAdmin(false);
      }
    },
    [api, isAdmin]
  );

  useEffect(() => {
    void loadAdminData(1);
  }, [loadAdminData]);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Administration</h1>
          <p>Role-based access, platform connectivity, user directory, and security audit trail.</p>
        </div>
        {isAdmin && (
          <button type="button" className="button button-primary" onClick={() => setUserDialog(true)}>
            <UserPlus size={16} />
            Add user
          </button>
        )}
      </div>

      <div className="admin-grid">
        <section className="stations-panel admin-card">
          <div className="admin-card-icon">
            <ShieldCheck size={19} />
          </div>
          <h2>Your access</h2>
          <p>Permissions are enforced by the API server for every protected route and action.</p>
          <dl>
            <div>
              <dt>Name</dt>
              <dd>{user.name}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{user.email}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>
                <span className="role-pill">{user.role}</span>
              </dd>
            </div>
          </dl>
        </section>

        <section className="stations-panel admin-card">
          <div className="admin-card-icon">
            <Command size={19} />
          </div>
          <h2>Service configuration</h2>
          <p>Live backend health for persistence and MQTT telemetry ingestion.</p>
          <dl>
            <div>
              <dt>MongoDB replica set</dt>
              <dd>
                <StatePill
                  label={serviceState?.database === "connected" ? "Connected" : "Unknown"}
                  tone={serviceState?.database === "connected" ? "green" : "gray"}
                />
              </dd>
            </div>
            <div>
              <dt>MQTT ingestion worker</dt>
              <dd>
                <StatePill
                  label={
                    serviceState?.mqtt === "connected"
                      ? "Connected"
                      : serviceState?.mqtt === "disabled"
                        ? "Not configured"
                        : serviceState?.mqtt || "Unavailable"
                  }
                  tone={
                    serviceState?.mqtt === "connected"
                      ? "green"
                      : serviceState?.mqtt === "connecting"
                        ? "amber"
                        : "gray"
                  }
                />
              </dd>
            </div>
            <div>
              <dt>Display timezone</dt>
              <dd>UTC</dd>
            </div>
          </dl>
          <p className="admin-note">
            Credentials and broker TLS certificates remain server-side in environment configuration.
          </p>
        </section>
      </div>

      {isAdmin ? (
        <>
          {adminError && <div className="form-error history-error">{adminError}</div>}

          <section className="stations-panel admin-table-panel">
            <div className="panel-head table-panel-head">
              <div>
                <h2>User directory</h2>
                <p>Operator, viewer, and administrator accounts with server-enforced roles</p>
              </div>
              <span className="count-badge">
                <Users size={13} />
                {users.length} {users.length === 1 ? "user" : "users"}
              </span>
            </div>
            {loadingAdmin && !users.length ? (
              <div className="simple-empty">Loading accounts…</div>
            ) : users.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>NAME</th>
                      <th>EMAIL</th>
                      <th>ROLE</th>
                      <th>STATUS</th>
                      <th>CREATED (UTC)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((entry) => (
                      <tr key={entry._id} className="static-row">
                        <td data-label="Name">
                          <strong>{entry.name}</strong>
                        </td>
                        <td className="mono-cell" data-label="Email">
                          {entry.email}
                        </td>
                        <td data-label="Role">
                          <span className="role-pill">{entry.role}</span>
                        </td>
                        <td data-label="Status">
                          <StatePill label={entry.active ? "Active" : "Disabled"} tone={entry.active ? "green" : "gray"} />
                        </td>
                        <td className="mono-cell" data-label="Created (UTC)">
                          {entry.createdAt ? formatUtcTimestamp(entry.createdAt) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="simple-empty">No user records available.</div>
            )}
          </section>

          <section className="stations-panel admin-table-panel">
            <div className="panel-head table-panel-head">
              <div>
                <h2>Audit trail</h2>
                <p>Authentication and privileged registry changes recorded by the API</p>
              </div>
            </div>
            {loadingAdmin && !auditLogs.length ? (
              <div className="simple-empty">Loading audit events…</div>
            ) : auditLogs.length ? (
              <>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>TIME (UTC)</th>
                        <th>ACTION</th>
                        <th>ACTOR</th>
                        <th>TARGET</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.map((entry, idx) => (
                        <tr key={entry._id || `${entry.action}-${idx}`} className="static-row">
                          <td className="mono-cell" data-label="Time (UTC)">
                            {formatUtcTimestamp(entry.createdAt)}
                          </td>
                          <td data-label="Action">
                            <span className="action-badge">{entry.action}</span>
                          </td>
                          <td className="mono-cell" data-label="Actor">
                            {entry.actorEmail || entry.actorId || "System"}
                          </td>
                          <td className="mono-cell" data-label="Target">
                            {entry.targetType ? `${entry.targetType} · ${entry.targetId || "—"}` : "Session"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="table-foot">
                  <span>
                    Page {auditPage} · {auditLogs.length} entries
                  </span>
                  <div>
                    <button
                      type="button"
                      aria-label="Previous audit page"
                      disabled={auditPage <= 1}
                      onClick={() => void loadAdminData(auditPage - 1)}
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <span className="current-page" aria-current="page">
                      {auditPage}
                    </span>
                    <button
                      type="button"
                      aria-label="Next audit page"
                      disabled={auditLogs.length < auditLimit}
                      onClick={() => void loadAdminData(auditPage + 1)}
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="simple-empty">No audit events recorded yet.</div>
            )}
          </section>
        </>
      ) : (
        <section className="stations-panel admin-note-panel">
          <div className="panel-head">
            <div>
              <h2>Restricted administration controls</h2>
              <p>User provisioning and audit log inspection require an Administrator role.</p>
            </div>
            <SlidersHorizontal size={16} className="muted" />
          </div>
        </section>
      )}

      {userDialog && (
        <UserDialog
          api={api}
          onClose={() => setUserDialog(false)}
          onSaved={() => {
            setUserDialog(false);
            void loadAdminData(1);
          }}
        />
      )}
    </>
  );
}

function UserDialog({
  api,
  onClose,
  onSaved,
}: {
  api: ApiCall;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "operator" as Role });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (form.password.length < 12) {
      setError("Password must be at least 12 characters long.");
      return;
    }
    if (new TextEncoder().encode(form.password).length > 72) {
      setError("Password must be at most 72 bytes.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/api/admin/users", {
        method: "POST",
        body: JSON.stringify(form),
      });
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to create user.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalDialog
      titleId="user-dialog-title"
      title="Create user account"
      subtitle="Provision a role-scoped operator, viewer, or administrator."
      onClose={onClose}
    >
      <form onSubmit={(event) => void submit(event)}>
        <label>
          Full name
          <input
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Alex Rivera"
          />
        </label>
        <label>
          Email address
          <input
            required
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="alex@company.com"
          />
        </label>
        <div className="form-two">
          <label>
            Role
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
              <option value="viewer">Viewer (read-only)</option>
              <option value="operator">Operator (alerts)</option>
              <option value="admin">Admin (full control)</option>
            </select>
          </label>
          <label>
            Password
            <input
              required
              type="password"
              minLength={12}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="12+ characters"
            />
          </label>
        </div>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="dialog-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>
            Cancel
          </button>
          <button disabled={busy} className="button button-primary">
            {busy ? "Creating…" : "Create user"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
