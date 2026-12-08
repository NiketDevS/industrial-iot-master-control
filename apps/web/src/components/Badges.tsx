import type { ReactNode } from "react";
import type { Tone } from "../types";

export function Metric({
  label,
  value,
  icon,
  note,
  tone = "neutral",
}: {
  label: string;
  value: string | number;
  icon: ReactNode;
  note: string;
  tone?: Tone;
}) {
  return (
    <article className={`metric metric-tone-${tone}`}>
      <div className="metric-head">
        <span>{label}</span>
        <i className={`metric-icon tone-${tone}`} aria-hidden="true">
          {icon}
        </i>
      </div>
      <strong>{value}</strong>
      <span className="metric-note">{note}</span>
    </article>
  );
}

export function StatePill({ label, tone }: { label: string; tone: Tone | string }) {
  return (
    <span className={`state-pill state-${tone}`}>
      <i aria-hidden="true" />
      {label}
    </span>
  );
}

export function Freshness({ value }: { value?: string }) {
  const tone = value === "fresh" ? "green" : value === "stale" ? "amber" : "gray";
  const label = value === "fresh" ? "Fresh" : value === "stale" ? "Stale" : "No data";
  return (
    <span className={`freshness fresh-${tone}`}>
      <span aria-hidden="true" />
      {label}
    </span>
  );
}

export function Sensor({
  label,
  value,
  unit,
  icon,
  tone = "neutral",
}: {
  label: string;
  value?: string | number;
  unit: string;
  icon: ReactNode;
  tone?: Tone;
}) {
  return (
    <div className={`sensor sensor-tone-${tone}`}>
      <div className="sensor-head">
        <span>{label}</span>
        <i aria-hidden="true">{icon}</i>
      </div>
      <strong>{value ?? "—"}</strong>
      <span>{unit}</span>
    </div>
  );
}
