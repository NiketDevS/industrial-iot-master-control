export type Role = "viewer" | "operator" | "admin";

export type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
};

export type StationReadings = {
  gas: number;
  baseline: number;
  temperature: number;
  humidity: number;
  quality: "Good" | "Moderate" | "Poor" | "Very Poor";
  relay: 0 | 1;
};

export type Station = {
  stationId: string;
  name: string;
  site?: string;
  active: boolean;
  location?: { latitude: number; longitude: number };
  lastStatusReceivedAt?: string;
  operationalState?: "Online" | "Offline" | "Maintenance";
  serialState?: "connected" | "connecting" | "disconnected";
  edgeAppVersion?: string;
  edgeLastReadingAt?: string | null;
  lastTelemetryAt?: string;
  dataFreshness?: "fresh" | "stale" | "no-data";
  readings?: StationReadings;
};

export type Fleet = {
  stations: Station[];
  summary: { total: number; online: number; attention: number };
};

export type Page = "Overview" | "Stations" | "Map" | "Analytics" | "Alerts" | "Administration";

export type ApiCall = (path: string, init?: RequestInit) => Promise<any>;

export type Reading = {
  eventId: string;
  sequence: number;
  capturedAt: string;
  receivedAt: string;
  readings: StationReadings;
};

export type AlertItem = {
  _id?: string;
  stationId?: string;
  stationName?: string;
  eventId?: string;
  ruleId?: string;
  title?: string;
  ruleName?: string;
  message?: string;
  status?: string;
  createdAt?: string;
  value?: number;
  threshold?: number;
  notes?: Array<{ userId: string; body: string; createdAt: string }>;
};

export type AlertRule = {
  _id: string;
  name: string;
  metric: "gas" | "temperature" | "humidity";
  operator: "above" | "below";
  threshold: number;
  scope: string;
  active: boolean;
  cooldownSeconds?: number;
  createdAt?: string;
};

export type AdminUser = {
  _id: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
  createdAt?: string;
};

export type AuditLogEntry = {
  _id?: string;
  actorId?: string;
  actorEmail?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Record<string, unknown>;
  createdAt: string;
};

export type Tone = "green" | "amber" | "red" | "gray" | "neutral";

export function getStationTones(station: Station) {
  const cloudTone: Tone =
    station.operationalState === "Online"
      ? "green"
      : station.operationalState === "Offline"
        ? "red"
        : station.operationalState === "Maintenance"
          ? "amber"
          : "gray";
  const serialTone: Tone =
    station.serialState === "connected"
      ? "green"
      : station.serialState === "disconnected"
        ? "red"
        : station.serialState === "connecting"
          ? "amber"
          : "gray";
  const quality = station.readings?.quality;
  const qualityTone: Tone =
    quality === "Good"
      ? "green"
      : quality === "Moderate"
        ? "amber"
        : quality === "Poor" || quality === "Very Poor"
          ? "red"
          : "gray";
  return { cloudTone, serialTone, qualityTone };
}

export function formatRelative(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Unknown";
  const delta = Math.max(0, Date.now() - timestamp);
  if (delta < 60000) return "Just now";
  if (delta < 3600000) return `${Math.floor(delta / 60000)}m ago`;
  if (delta < 86400000) return `${Math.floor(delta / 3600000)}h ago`;
  return new Date(value).toLocaleDateString([], { month: "short", day: "numeric" });
}

export function formatUtcTimestamp(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Unknown";
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "UTC",
  });
}

function csvCell(value: string | number) {
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
