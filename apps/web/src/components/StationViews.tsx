import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  Factory,
  Gauge,
  MapPin,
  MoreHorizontal,
  RefreshCw,
  SlidersHorizontal,
  Waves,
  X,
} from "lucide-react";
import { Freshness, Sensor, StatePill } from "./Badges";
import {
  downloadCsv,
  formatRelative,
  formatUtcTimestamp,
  getStationTones,
  type ApiCall,
  type Reading,
  type Station,
} from "../types";

export function StationRow({ station, onClick }: { station: Station; onClick: () => void }) {
  const { cloudTone, serialTone, qualityTone } = getStationTones(station);
  const readings = station.readings;
  return (
    <tr
      onClick={onClick}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick();
        }
      }}
    >
      <td>
        <div className="station-name">
          <span className="station-icon">
            <Factory size={16} />
          </span>
          <span>
            <strong>{station.name}</strong>
            <small>{station.stationId}</small>
          </span>
        </div>
      </td>
      <td>{station.site || <span className="muted">Not set</span>}</td>
      <td>
        <StatePill label={station.operationalState || "Unknown"} tone={cloudTone} />
      </td>
      <td>
        <StatePill label={station.serialState || "Unknown"} tone={serialTone} />
      </td>
      <td>
        {readings ? (
          <div className="row-telemetry">
            <span className="row-metric">
              Gas <strong>{readings.gas}</strong>
            </span>
            <span className="row-metric">{readings.temperature} °C</span>
            <span className={`quality-chip quality-chip-${qualityTone}`}>{readings.quality}</span>
          </div>
        ) : (
          <span className="muted">No telemetry</span>
        )}
      </td>
      <td>{station.lastTelemetryAt ? formatRelative(station.lastTelemetryAt) : <span className="muted">No readings</span>}</td>
      <td>
        <Freshness value={station.dataFreshness} />
      </td>
      <td>
        <button
          type="button"
          className="row-more"
          aria-label={`Open ${station.name}`}
          onClick={(event) => {
            event.stopPropagation();
            onClick();
          }}
        >
          <ChevronRight size={16} />
        </button>
      </td>
    </tr>
  );
}

export function StationDetail({
  api,
  station,
  readings,
  onBack,
  onRefresh,
  onShowOnMap,
}: {
  api: ApiCall;
  station: Station;
  readings?: Station["readings"];
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onShowOnMap: (stationId: string) => void;
}) {
  const { cloudTone, serialTone, qualityTone } = getStationTones(station);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  async function copyStationId() {
    try {
      await navigator.clipboard.writeText(station.stationId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard may be unavailable in restricted contexts */
    }
    setMenuOpen(false);
  }

  return (
    <>
      <button type="button" className="back-link" onClick={onBack}>
        <ChevronLeft size={16} />
        Back to fleet overview
      </button>

      <div className="page-heading detail-heading">
        <div>
          <h1>{station.name}</h1>
          <p>
            {station.site || "Facility not set"} <span className="dot-separator">·</span> {station.stationId}
          </p>
        </div>
        <div className="heading-actions">
          <Freshness value={station.dataFreshness} />
          <div className="action-menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="button button-secondary"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <MoreHorizontal size={16} />
              Station actions
            </button>
            {menuOpen && (
              <div className="action-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    void onRefresh();
                  }}
                >
                  <RefreshCw size={14} />
                  Refresh live state
                </button>
                <button type="button" role="menuitem" onClick={() => void copyStationId()}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? "Station ID copied" : "Copy Station ID"}
                </button>
                {station.location && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onShowOnMap(station.stationId);
                    }}
                  >
                    <MapPin size={14} />
                    Locate on station map
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="detail-status">
        <span>
          Cloud state <StatePill label={station.operationalState || "Unknown"} tone={cloudTone} />
        </span>
        <span>
          Serial sensor <StatePill label={station.serialState || "Unknown"} tone={serialTone} />
        </span>
        <span>
          Last status{" "}
          <strong>
            {station.lastStatusReceivedAt ? formatRelative(station.lastStatusReceivedAt) : "Not received"}
          </strong>
        </span>
        <span>
          Last telemetry{" "}
          <strong>{station.lastTelemetryAt ? formatRelative(station.lastTelemetryAt) : "Not received"}</strong>
        </span>
      </div>

      <div className="sensor-grid">
        <Sensor label="Gas reading" value={readings?.gas} unit="Calibration unit pending" icon={<Waves size={17} />} />
        <Sensor label="Baseline" value={readings?.baseline} unit="Sensor units" icon={<Activity size={17} />} />
        <Sensor label="Temperature" value={readings?.temperature} unit="°C" icon={<Gauge size={17} />} />
        <Sensor label="Humidity" value={readings?.humidity} unit="% RH" icon={<Activity size={17} />} />
        <Sensor
          label="Air quality"
          value={readings?.quality}
          unit="Edge category"
          icon={<Waves size={17} />}
          tone={readings ? qualityTone : "neutral"}
        />
        <Sensor
          label="Relay state"
          value={readings?.relay === undefined ? undefined : readings.relay ? "On" : "Off"}
          unit="Telemetry only"
          icon={<SlidersHorizontal size={17} />}
        />
      </div>

      <div className="detail-grid">
        <HistoryPanel api={api} stationId={station.stationId} />
        <section className="stations-panel metadata-panel">
          <div className="panel-head">
            <div>
              <h2>Station configuration</h2>
              <p>Registry & edge status metadata</p>
            </div>
          </div>
          <dl>
            <div>
              <dt>Station ID</dt>
              <dd className="mono-cell">{station.stationId}</dd>
            </div>
            <div>
              <dt>Registry status</dt>
              <dd>{station.active ? "Active" : "Inactive"}</dd>
            </div>
            <div>
              <dt>Facility</dt>
              <dd>{station.site || "Not configured"}</dd>
            </div>
            <div>
              <dt>Coordinates</dt>
              <dd className="mono-cell">
                {station.location ? `${station.location.latitude}, ${station.location.longitude}` : "Not configured"}
              </dd>
            </div>
            <div>
              <dt>Edge app</dt>
              <dd>{station.edgeAppVersion || "Unknown"}</dd>
            </div>
            <div>
              <dt>Last Edge reading</dt>
              <dd>{station.edgeLastReadingAt ? formatRelative(station.edgeLastReadingAt) : "Not reported"}</dd>
            </div>
            <div>
              <dt>Data freshness</dt>
              <dd>
                <Freshness value={station.dataFreshness} />
              </dd>
            </div>
          </dl>
          <p className="unit-note">
            The Edge protocol preserves gas values; physical units and calibration are not defined by its shared schema.
          </p>
        </section>
      </div>
    </>
  );
}

function HistoryPanel({ api, stationId }: { api: ApiCall; stationId: string }) {
  const [items, setItems] = useState<Reading[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const limit = 20;

  const load = useCallback(
    async (pageToLoad = 1) => {
      setLoading(true);
      setError("");
      const params = new URLSearchParams({ page: String(pageToLoad), limit: String(limit) });
      if (query) {
        const [startDate, endDate] = query.split("|");
        params.set("from", `${startDate}T00:00:00.000Z`);
        params.set("to", `${endDate}T23:59:59.999Z`);
      }
      try {
        const response = await api(`/api/stations/${encodeURIComponent(stationId)}/readings?${params}`);
        setItems(response.items || []);
        setPage(pageToLoad);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Unable to load telemetry history.");
      } finally {
        setLoading(false);
      }
    },
    [api, limit, query, stationId]
  );

  useEffect(() => {
    void load(1);
  }, [load]);

  function applyRange() {
    if (from && to && from > to) {
      setError("The end date must be on or after the start date.");
      return;
    }
    setQuery(from && to ? `${from}|${to}` : "");
  }

  return (
    <section className="stations-panel history-panel">
      <div className="panel-head">
        <div>
          <h2>Telemetry history</h2>
          <p>Captured event time and central receipt time · UTC</p>
        </div>
        <button
          type="button"
          className="button button-secondary"
          disabled={!items.length}
          onClick={() =>
            downloadCsv(
              `${stationId}-telemetry.csv`,
              [
                "Event ID",
                "Sequence",
                "Captured at UTC",
                "Received at UTC",
                "Gas",
                "Baseline",
                "Temperature °C",
                "Humidity %",
                "Quality",
                "Relay",
              ],
              items.map((item) => [
                item.eventId,
                item.sequence,
                item.capturedAt,
                item.receivedAt,
                item.readings.gas,
                item.readings.baseline,
                item.readings.temperature,
                item.readings.humidity,
                item.readings.quality,
                item.readings.relay,
              ])
            )
          }
        >
          <Download size={15} />
          Export CSV
        </button>
      </div>

      <div className="history-filters">
        <label>
          From
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label>
          To
          <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <button type="button" className="button button-secondary" onClick={applyRange}>
          Apply range
        </button>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => {
            setFrom("");
            setTo("");
            setQuery("");
          }}
        >
          Clear
        </button>
      </div>

      {error && <div className="form-error history-error">{error}</div>}

      {loading ? (
        <div className="history-empty">
          <Clock3 size={20} />
          <span>Loading saved readings…</span>
        </div>
      ) : items.length ? (
        <>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>CAPTURED (UTC)</th>
                  <th>RECEIVED (UTC)</th>
                  <th>EVENT ID</th>
                  <th>GAS*</th>
                  <th>TEMP °C</th>
                  <th>HUMIDITY</th>
                  <th>QUALITY</th>
                  <th>RELAY</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const qTone =
                    item.readings.quality === "Good"
                      ? "green"
                      : item.readings.quality === "Moderate"
                        ? "amber"
                        : "red";
                  return (
                    <tr key={item.eventId} className="static-row">
                      <td className="mono-cell">{formatUtcTimestamp(item.capturedAt)}</td>
                      <td className="mono-cell">{formatUtcTimestamp(item.receivedAt)}</td>
                      <td className="mono-cell">{item.eventId}</td>
                      <td className="num-cell">{item.readings.gas}</td>
                      <td className="num-cell">{item.readings.temperature}</td>
                      <td className="num-cell">{item.readings.humidity}%</td>
                      <td>
                        <span className={`quality-chip quality-chip-${qTone}`}>{item.readings.quality}</span>
                      </td>
                      <td>{item.readings.relay ? "On" : "Off"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-foot">
            <span>
              Page {page} · {items.length} events
            </span>
            <div>
              <button
                type="button"
                aria-label="Previous page"
                disabled={page <= 1}
                onClick={() => void load(page - 1)}
              >
                <ChevronLeft size={16} />
              </button>
              <button type="button" className="current-page">
                {page}
              </button>
              <button
                type="button"
                aria-label="Next page"
                disabled={items.length < limit}
                onClick={() => void load(page + 1)}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="history-empty">
          <Clock3 size={20} />
          <strong>No telemetry for this range</strong>
          <span>Only persisted station events appear here.</span>
        </div>
      )}
      <p className="unit-note">* Gas unit is awaiting verification against the Edge sensor calibration.</p>
    </section>
  );
}

export function StationDialog({
  api,
  onClose,
  onSaved,
}: {
  api: ApiCall;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    stationId: "",
    name: "",
    site: "",
    latitude: "",
    longitude: "",
    timezone: "UTC",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    if ((form.latitude && !form.longitude) || (!form.latitude && form.longitude)) {
      setError("Provide both latitude and longitude, or leave both empty.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/api/stations", {
        method: "POST",
        body: JSON.stringify({
          stationId: form.stationId,
          name: form.name,
          site: form.site,
          timezone: form.timezone,
          ...(form.latitude && form.longitude
            ? { latitude: Number(form.latitude), longitude: Number(form.longitude) }
            : {}),
        }),
      });
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to register station.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <section
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="dialog-head">
          <div>
            <h2 id="dialog-title">Register station</h2>
            <p>Add an autonomous station to the central fleet registry.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <form onSubmit={(event) => void save(event)}>
          <label>
            Station ID
            <input
              required
              pattern="[A-Za-z0-9_-]+"
              value={form.stationId}
              onChange={(e) => setForm({ ...form, stationId: e.target.value })}
              placeholder="PLANT001"
            />
            <span className="field-hint">Alphanumeric characters, hyphens, and underscores only.</span>
          </label>
          <label>
            Station name
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="North production hall"
            />
          </label>
          <label>
            Facility or site
            <input
              required
              value={form.site}
              onChange={(e) => setForm({ ...form, site: e.target.value })}
              placeholder="North campus"
            />
          </label>
          <div className="form-two">
            <label>
              Latitude
              <input
                type="number"
                step="any"
                min={-90}
                max={90}
                value={form.latitude}
                onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                placeholder="Optional"
              />
            </label>
            <label>
              Longitude
              <input
                type="number"
                step="any"
                min={-180}
                max={180}
                value={form.longitude}
                onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                placeholder="Optional"
              />
            </label>
          </div>
          <label>
            Display timezone
            <input value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
          </label>
          {error && <div className="form-error">{error}</div>}
          <div className="dialog-actions">
            <button type="button" className="button button-secondary" onClick={onClose}>
              Cancel
            </button>
            <button disabled={busy} className="button button-primary">
              {busy ? "Saving…" : "Register station"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
