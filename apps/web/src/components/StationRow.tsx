import { ChevronRight, Factory } from "lucide-react";
import { Freshness, StatePill } from "./Badges";
import { formatRelative, getStationTones, type Station } from "../types";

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
      <td data-label="Station">
        <div className="station-name">
          <span className="station-icon" aria-hidden="true">
            <Factory size={16} />
          </span>
          <span>
            <strong>{station.name}</strong>
            <small>{station.stationId}</small>
          </span>
        </div>
      </td>
      <td data-label="Facility">{station.site || <span className="muted">Not set</span>}</td>
      <td data-label="Cloud state">
        <StatePill label={station.operationalState || "Unknown"} tone={cloudTone} />
      </td>
      <td data-label="Serial state">
        <StatePill label={station.serialState || "Unknown"} tone={serialTone} />
      </td>
      <td data-label="Latest telemetry">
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
      <td data-label="Last reading">
        {station.lastTelemetryAt ? formatRelative(station.lastTelemetryAt) : <span className="muted">No readings</span>}
      </td>
      <td data-label="Data status">
        <Freshness value={station.dataFreshness} />
      </td>
      <td className="row-action-cell">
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
