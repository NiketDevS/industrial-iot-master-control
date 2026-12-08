import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { AlertTriangle, ArrowRight, Compass, Layers, LocateFixed, Minus, Plus, RotateCcw } from "lucide-react";
import { Freshness, StatePill } from "./Badges";
import { formatRelative, getStationTones, type AlertItem, type Station, type Tone } from "../types";

type MapFilter = "all" | "online" | "attention";
type MapStyle = "light" | "street" | "satellite";

const TILE_CONFIG: Record<MapStyle, { url: string; attribution: string; subdomains?: string; maxZoom: number }> = {
  light: {
    url:
      import.meta.env.VITE_MAP_TILE_URL ||
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri &mdash; Sources: Esri, HERE, Garmin, USGS, NGA, OpenStreetMap contributors",
    maxZoom: 18,
  },
  street: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri &mdash; Sources: Esri, DeLorme, NAVTEQ, TomTom, USGS, OpenStreetMap contributors",
    maxZoom: 18,
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
    maxZoom: 18,
  },
};

function createMarkerButton() {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "map-marker map-marker-leaflet";

  const dot = document.createElement("i");
  const pill = document.createElement("span");
  const title = document.createElement("strong");
  const status = document.createElement("small");
  const alertDot = document.createElement("em");
  alertDot.className = "marker-alert-dot";

  pill.append(title, status, alertDot);
  button.append(dot, pill);
  return button;
}

function syncMarkerButton(
  button: HTMLButtonElement,
  station: Station,
  cloudTone: Tone,
  alertCount: number,
  isHovered: boolean
) {
  button.className = `map-marker map-marker-leaflet${isHovered ? " map-marker-active" : ""}`;
  button.setAttribute("aria-label", `${station.name} (${station.stationId}), ${station.operationalState || "Unknown"}`);
  if (isHovered) {
    button.setAttribute("aria-describedby", `map-tip-${station.stationId}`);
  } else {
    button.removeAttribute("aria-describedby");
  }

  const dot = button.querySelector("i");
  if (dot) dot.className = `dot-${cloudTone}`;

  const title = button.querySelector("span strong");
  if (title) title.textContent = station.name;

  const status = button.querySelector("span small");
  if (status) status.textContent = station.operationalState || "Unknown";

  const alertDot = button.querySelector(".marker-alert-dot") as HTMLElement | null;
  if (alertDot) {
    alertDot.style.display = alertCount > 0 ? "" : "none";
    if (alertCount > 0) alertDot.setAttribute("aria-label", `${alertCount} open alerts`);
  }
}

export function MapPage({
  stations,
  alerts,
  focusStationId,
  onClearFocus,
  onSelect,
}: {
  stations: Station[];
  alerts: AlertItem[];
  focusStationId?: string | null;
  onClearFocus?: () => void;
  onSelect: (station: Station) => void;
}) {
  const [mapFilter, setMapFilter] = useState<MapFilter>("all");
  const [mapStyle, setMapStyle] = useState<MapStyle>("light");
  const [tilesOffline, setTilesOffline] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(14);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [cardPos, setCardPos] = useState<{
    left: number;
    top: number;
    placement: "above" | "below" | "right" | "left";
  } | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markerMapRef = useRef<
    Map<string, { marker: L.Marker; button: HTMLButtonElement; station: Station }>
  >(new Map());
  const hasInitialFitRef = useRef(false);
  const closeTimer = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;

  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const prefersReducedMotion = useCallback(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    []
  );

  const located = useMemo(
    () =>
      stations.filter(
        (station) =>
          station.location &&
          Number.isFinite(station.location.latitude) &&
          Number.isFinite(station.location.longitude)
      ),
    [stations]
  );

  const filteredLocated = useMemo(() => {
    if (mapFilter === "all") return located;
    if (mapFilter === "online") return located.filter((s) => s.operationalState === "Online");
    return located.filter(
      (s) =>
        s.operationalState === "Offline" ||
        s.operationalState === "Maintenance" ||
        s.dataFreshness === "stale" ||
        s.dataFreshness === "no-data"
    );
  }, [located, mapFilter]);

  const openAlertsByStation = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const alert of alerts) {
      const id = typeof alert.stationId === "string" ? alert.stationId : "";
      if (id) counts[id] = (counts[id] || 0) + 1;
    }
    return counts;
  }, [alerts]);

  const boundsSummary = useMemo(() => {
    if (!filteredLocated.length) return null;
    const lats = filteredLocated.map((station) => station.location!.latitude);
    const lons = filteredLocated.map((station) => station.location!.longitude);
    return {
      minLat: Math.min(...lats),
      maxLat: Math.max(...lats),
      minLon: Math.min(...lons),
      maxLon: Math.max(...lons),
    };
  }, [filteredLocated]);

  const cancelClose = useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const scheduleClose = useCallback(
    (stationId: string) => {
      cancelClose();
      closeTimer.current = window.setTimeout(() => {
        setActiveId((current) => (current === stationId ? null : current));
      }, 110);
    },
    [cancelClose]
  );

  const openTooltip = useCallback(
    (stationId: string) => {
      cancelClose();
      setActiveId(stationId);
    },
    [cancelClose]
  );

  const fitStationsInView = useCallback(
    (list: Station[], animate = true) => {
      const map = mapRef.current;
      const first = list[0];
      if (!map || !first?.location) return;
      const shouldAnimate = animate && !prefersReducedMotion();
      if (list.length === 1) {
        map.setView([first.location.latitude, first.location.longitude], 14, { animate: shouldAnimate });
        return;
      }
      const latLngs = list.map((s) => [s.location!.latitude, s.location!.longitude] as [number, number]);
      map.fitBounds(L.latLngBounds(latLngs), { padding: [70, 70], maxZoom: 15, animate: shouldAnimate });
    },
    [prefersReducedMotion]
  );

  const flyToStation = useCallback(
    (station: Station) => {
      const map = mapRef.current;
      if (!map || !station.location) return;
      const targetZoom = Math.max(map.getZoom(), 14);
      if (prefersReducedMotion()) {
        map.setView([station.location.latitude, station.location.longitude], targetZoom, { animate: false });
      } else {
        map.flyTo([station.location.latitude, station.location.longitude], targetZoom, { duration: 0.45 });
      }
      openTooltip(station.stationId);
    },
    [openTooltip, prefersReducedMotion]
  );

  const activeStation = useMemo(
    () => filteredLocated.find((station) => station.stationId === activeId) || null,
    [filteredLocated, activeId]
  );

  const updatePosition = useCallback(() => {
    if (!activeStation || !canvasRef.current || !tooltipRef.current) {
      setCardPos(null);
      return;
    }
    const canvas = canvasRef.current;
    const tip = tooltipRef.current;
    const canvasRect = canvas.getBoundingClientRect();
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    const markerEntry = markerMapRef.current.get(activeStation.stationId);

    let mLeft: number;
    let mRight: number;
    let mTop: number;
    let mBottom: number;
    let mCx: number;
    let mCy: number;

    if (markerEntry) {
      const mr = markerEntry.button.getBoundingClientRect();
      mLeft = mr.left - canvasRect.left;
      mRight = mr.right - canvasRect.left;
      mTop = mr.top - canvasRect.top;
      mBottom = mr.bottom - canvasRect.top;
      mCx = (mLeft + mRight) / 2;
      mCy = (mTop + mBottom) / 2;
    } else {
      mCx = W / 2;
      mCy = H / 2;
      mLeft = mCx - 28;
      mRight = mCx + 28;
      mTop = mCy - 14;
      mBottom = mCy + 14;
    }

    const pad = 14;
    const gap = 12;
    const clamp = (value: number, min: number, max: number) =>
      Math.min(Math.max(value, min), Math.max(min, max));

    let placement: "above" | "below" | "right" | "left" = "above";
    let left = clamp(mCx - tw / 2, pad, W - tw - pad);
    let top = pad;

    if (mTop - gap - th >= pad) {
      placement = "above";
      top = mTop - gap - th;
    } else if (H - mBottom - gap - th >= pad) {
      placement = "below";
      top = mBottom + gap;
    } else if (W - mRight - gap - tw >= pad) {
      placement = "right";
      left = mRight + gap;
      top = clamp(mCy - th / 2, pad, H - th - pad);
    } else if (mLeft - gap - tw >= pad) {
      placement = "left";
      left = mLeft - gap - tw;
      top = clamp(mCy - th / 2, pad, H - th - pad);
    } else {
      placement = mTop >= H - mBottom ? "above" : "below";
      top = clamp(placement === "above" ? mTop - gap - th : mBottom + gap, pad, H - th - pad);
    }

    setCardPos({ left: Math.round(left), top: Math.round(top), placement });
  }, [activeStation]);

  // Initialize Leaflet instance when located stations exist
  useEffect(() => {
    if (!located.length || !mapHostRef.current || mapRef.current) return;

    const map = L.map(mapHostRef.current, {
      zoomControl: false,
      attributionControl: true,
      minZoom: 2,
      maxZoom: 18,
      worldCopyJump: true,
    });

    const markersLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersLayer;

    map.on("zoomend", () => setZoomLevel(map.getZoom()));
    map.on("dragstart", () => setActiveId(null));
    map.on("click", () => setActiveId(null));

    return () => {
      markerMapRef.current.clear();
      markersLayer.clearLayers();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      hasInitialFitRef.current = false;
    };
  }, [located.length]);

  // Sync base tile layer when map style changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      tileLayerRef.current.remove();
      tileLayerRef.current = null;
    }

    setTilesOffline(false);
    const cfg = TILE_CONFIG[mapStyle];
    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
      ...(cfg.subdomains ? { subdomains: cfg.subdomains } : {}),
    });
    layer.on("load", () => setTilesOffline(false));
    layer.on("tileerror", () => setTilesOffline(true));
    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [mapStyle, located.length]);

  // Keep tooltip anchored while map moves/zooms (RAF-throttled)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handleMove = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        updatePosition();
      });
    };
    map.on("move", handleMove);
    map.on("zoom", handleMove);
    return () => {
      map.off("move", handleMove);
      map.off("zoom", handleMove);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [updatePosition]);

  // Sync markers in-place without destroying DOM nodes during live telemetry updates
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    const visibleIds = new Set(filteredLocated.map((s) => s.stationId));

    for (const [id, entry] of markerMapRef.current.entries()) {
      if (!visibleIds.has(id)) {
        layer.removeLayer(entry.marker);
        markerMapRef.current.delete(id);
      }
    }

    for (const station of filteredLocated) {
      const { cloudTone } = getStationTones(station);
      const alertCount = openAlertsByStation[station.stationId] || 0;
      const isHovered = activeId === station.stationId;
      const latLng: [number, number] = [station.location!.latitude, station.location!.longitude];

      const existing = markerMapRef.current.get(station.stationId);
      if (existing) {
        existing.station = station;
        existing.marker.setLatLng(latLng);
        existing.marker.setZIndexOffset(isHovered ? 600 : 0);
        syncMarkerButton(existing.button, station, cloudTone, alertCount, isHovered);
      } else {
        const button = createMarkerButton();
        syncMarkerButton(button, station, cloudTone, alertCount, isHovered);
        L.DomEvent.disableClickPropagation(button);
        L.DomEvent.disableScrollPropagation(button);

        button.addEventListener("mouseenter", () => openTooltip(station.stationId));
        button.addEventListener("mouseleave", () => scheduleClose(station.stationId));
        button.addEventListener("focus", () => openTooltip(station.stationId));
        button.addEventListener("blur", (event) => {
          const next = event.relatedTarget as Node | null;
          if (next && (tooltipRef.current?.contains(next) || button.contains(next))) return;
          scheduleClose(station.stationId);
        });
        button.addEventListener("click", () => {
          const isCoarse = window.matchMedia("(pointer: coarse)").matches;
          if (isCoarse && activeIdRef.current !== station.stationId) {
            openTooltip(station.stationId);
            return;
          }
          const latest = markerMapRef.current.get(station.stationId)?.station || station;
          onSelectRef.current(latest);
        });

        const icon = L.divIcon({
          className: "airgrid-leaflet-marker",
          html: button,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker(latLng, { icon, keyboard: false, zIndexOffset: isHovered ? 600 : 0 });
        marker.addTo(layer);
        markerMapRef.current.set(station.stationId, { marker, button, station });
      }
    }

    if (!hasInitialFitRef.current && filteredLocated.length > 0) {
      fitStationsInView(filteredLocated, false);
      hasInitialFitRef.current = true;
      setZoomLevel(map.getZoom());
    }
  }, [filteredLocated, openAlertsByStation, activeId, fitStationsInView, openTooltip, scheduleClose]);

  // Refit bounds when filter changes intentionally
  const prevFilterRef = useRef<MapFilter>(mapFilter);
  useEffect(() => {
    if (prevFilterRef.current !== mapFilter) {
      prevFilterRef.current = mapFilter;
      if (filteredLocated.length) fitStationsInView(filteredLocated, true);
    }
  }, [mapFilter, filteredLocated, fitStationsInView]);

  // Handle "Locate on station map" navigation from StationDetail
  useEffect(() => {
    if (!focusStationId) return;
    const target = located.find((s) => s.stationId === focusStationId);
    if (target) {
      setMapFilter("all");
      flyToStation(target);
      onClearFocus?.();
    }
  }, [focusStationId, located, flyToStation, onClearFocus]);

  useEffect(() => () => cancelClose(), [cancelClose]);

  useEffect(() => {
    if (!activeId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeId]);

  useLayoutEffect(() => {
    updatePosition();
    if (!activeStation) return;
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [activeStation, updatePosition]);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Station map</h1>
          <p>
            Interactive geographical map of stations with administrator-configured coordinates. Hover, focus, or tap a
            marker to inspect live telemetry.
          </p>
        </div>
        {located.length > 0 && (
          <div className="heading-actions">
            <div className="segmented map-style-switch" role="group" aria-label="Map background style">
              <button
                type="button"
                aria-pressed={mapStyle === "light"}
                className={mapStyle === "light" ? "selected" : ""}
                onClick={() => setMapStyle("light")}
              >
                <Layers size={13} aria-hidden="true" />
                Light map
              </button>
              <button
                type="button"
                aria-pressed={mapStyle === "street"}
                className={mapStyle === "street" ? "selected" : ""}
                onClick={() => setMapStyle("street")}
              >
                Street map
              </button>
              <button
                type="button"
                aria-pressed={mapStyle === "satellite"}
                className={mapStyle === "satellite" ? "selected" : ""}
                onClick={() => setMapStyle("satellite")}
              >
                Satellite
              </button>
            </div>
            <div className="segmented map-filter-group" role="group" aria-label="Filter plotted stations">
              <button
                type="button"
                aria-pressed={mapFilter === "all"}
                className={mapFilter === "all" ? "selected" : ""}
                onClick={() => setMapFilter("all")}
              >
                All ({located.length})
              </button>
              <button
                type="button"
                aria-pressed={mapFilter === "online"}
                className={mapFilter === "online" ? "selected" : ""}
                onClick={() => setMapFilter("online")}
              >
                Online ({located.filter((s) => s.operationalState === "Online").length})
              </button>
              <button
                type="button"
                aria-pressed={mapFilter === "attention"}
                className={mapFilter === "attention" ? "selected" : ""}
                onClick={() => setMapFilter("attention")}
              >
                Attention
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="map-panel">
        <div className="map-toolbar">
          <div className="map-toolbar-left">
            <span className="map-count-pill">
              <LocateFixed size={15} />
              {filteredLocated.length} of {located.length} located{" "}
              {located.length === 1 ? "station" : "stations"}
            </span>
            <div className="map-legend" aria-label="Station status legend">
              <span><i className="dot-green" />Online</span>
              <span><i className="dot-amber" />Maintenance</span>
              <span><i className="dot-red" />Offline</span>
              <span><i className="dot-gray" />Unknown</span>
            </div>
          </div>
          <span className="map-tile-disclaimer">
            {tilesOffline
              ? "Map tiles unreachable · Showing coordinate grid"
              : "Click a station below to zoom in, or click a marker for details"}
          </span>
        </div>

        {located.length ? (
          <>
            <div className="map-canvas" ref={canvasRef}>
              <div className="map-grid map-grid-underlay" />
              <div className="map-leaflet-host" ref={mapHostRef} />

              {filteredLocated.length === 0 && (
                <div className="map-filter-empty">
                  <strong>No stations match this filter</strong>
                  <span>Switch back to All to inspect all located stations.</span>
                  <button type="button" className="button button-secondary" onClick={() => setMapFilter("all")}>
                    Show all stations
                  </button>
                </div>
              )}

              <div className="map-controls" aria-label="Map zoom controls">
                <button
                  type="button"
                  title="Zoom in"
                  aria-label="Zoom in"
                  disabled={zoomLevel >= 18}
                  onClick={() => mapRef.current?.zoomIn()}
                >
                  <Plus size={14} />
                </button>
                <button
                  type="button"
                  title="Zoom out"
                  aria-label="Zoom out"
                  disabled={zoomLevel <= 2}
                  onClick={() => mapRef.current?.zoomOut()}
                >
                  <Minus size={14} />
                </button>
                <button
                  type="button"
                  title="Fit all stations"
                  aria-label="Fit all stations"
                  onClick={() => fitStationsInView(filteredLocated, true)}
                >
                  <RotateCcw size={13} />
                </button>
              </div>

              <div className="map-coordinate-note">
                <Compass size={13} />
                {boundsSummary
                  ? boundsSummary.minLat === boundsSummary.maxLat && boundsSummary.minLon === boundsSummary.maxLon
                    ? `${boundsSummary.minLat.toFixed(4)}, ${boundsSummary.minLon.toFixed(4)}`
                    : `Lat ${boundsSummary.minLat.toFixed(2)}–${boundsSummary.maxLat.toFixed(2)} · Lon ${boundsSummary.minLon.toFixed(2)}–${boundsSummary.maxLon.toFixed(2)}`
                  : "Map view"}
                {` · z${Math.round(zoomLevel)}`}
              </div>

              {activeStation &&
                (() => {
                  const station = activeStation;
                  const { cloudTone, serialTone, qualityTone } = getStationTones(station);
                  const readings = station.readings;
                  const alertCount = openAlertsByStation[station.stationId] || 0;
                  return (
                    <div
                      ref={tooltipRef}
                      id={`map-tip-${station.stationId}`}
                      role="tooltip"
                      className={`map-tooltip map-tooltip-${cardPos?.placement || "above"}`}
                      style={{
                        left: cardPos?.left ?? 0,
                        top: cardPos?.top ?? 0,
                        visibility: cardPos ? "visible" : "hidden",
                      }}
                      onMouseEnter={cancelClose}
                      onMouseLeave={() => scheduleClose(station.stationId)}
                    >
                      <div className="map-tip-head">
                        <div className="map-tip-title">
                          <strong>{station.name}</strong>
                          <span>
                            {station.stationId} · {station.site || "Facility not set"}
                          </span>
                        </div>
                        {(alertCount > 0 || !station.active) && (
                          <div className="map-tip-badges">
                            {alertCount > 0 && (
                              <span className="map-tip-alert">
                                <AlertTriangle size={12} />
                                {alertCount} {alertCount === 1 ? "alert" : "alerts"}
                              </span>
                            )}
                            {!station.active && <span className="map-tip-inactive">Inactive</span>}
                          </div>
                        )}
                      </div>

                      <div className="map-tip-status">
                        <div>
                          <small>Cloud</small>
                          <StatePill label={station.operationalState || "Unknown"} tone={cloudTone} />
                        </div>
                        <div>
                          <small>Serial</small>
                          <StatePill label={station.serialState || "Unknown"} tone={serialTone} />
                        </div>
                        <div>
                          <small>Freshness</small>
                          <Freshness value={station.dataFreshness} />
                        </div>
                      </div>

                      <div className="map-tip-readings">
                        <div>
                          <small>Gas</small>
                          <strong>{readings ? readings.gas : "—"}</strong>
                        </div>
                        <div>
                          <small>Baseline</small>
                          <strong>{readings ? readings.baseline : "—"}</strong>
                        </div>
                        <div>
                          <small>Temp</small>
                          <strong>{readings ? `${readings.temperature} °C` : "—"}</strong>
                        </div>
                        <div>
                          <small>Humidity</small>
                          <strong>{readings ? `${readings.humidity}%` : "—"}</strong>
                        </div>
                        <div>
                          <small>Quality</small>
                          <strong className={readings ? `quality-${qualityTone}` : ""}>
                            {readings ? readings.quality : "—"}
                          </strong>
                        </div>
                        <div>
                          <small>Relay</small>
                          <strong>{readings ? (readings.relay ? "On" : "Off") : "—"}</strong>
                        </div>
                      </div>

                      <dl className="map-tip-meta">
                        <div>
                          <dt>Last telemetry</dt>
                          <dd>{station.lastTelemetryAt ? formatRelative(station.lastTelemetryAt) : "No readings"}</dd>
                        </div>
                        <div>
                          <dt>Last status</dt>
                          <dd>
                            {station.lastStatusReceivedAt
                              ? formatRelative(station.lastStatusReceivedAt)
                              : "Not received"}
                          </dd>
                        </div>
                        <div>
                          <dt>Edge reading</dt>
                          <dd>
                            {station.edgeLastReadingAt ? formatRelative(station.edgeLastReadingAt) : "Not reported"}
                          </dd>
                        </div>
                        <div>
                          <dt>Edge app</dt>
                          <dd>{station.edgeAppVersion || "Unknown"}</dd>
                        </div>
                        <div className="map-tip-coords">
                          <dt>Coordinates</dt>
                          <dd>
                            {station.location!.latitude}, {station.location!.longitude}
                          </dd>
                        </div>
                      </dl>

                      <div className="map-tip-foot">
                        <span>Open full telemetry</span>
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => onSelect(station)}
                          onBlur={(event) => {
                            const next = event.relatedTarget as Node | null;
                            const markerBtn = markerMapRef.current.get(station.stationId)?.button;
                            if (next && (tooltipRef.current?.contains(next) || markerBtn?.contains(next))) return;
                            scheduleClose(station.stationId);
                          }}
                        >
                          Open details <ArrowRight size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })()}
            </div>

            {filteredLocated.length > 0 && (
              <div className="map-station-strip" aria-label="Quick station selector">
                <span className="map-strip-label">Stations</span>
                <div className="map-strip-pills">
                  {filteredLocated.map((station) => {
                    const { cloudTone } = getStationTones(station);
                    const isFocused = activeId === station.stationId;
                    return (
                      <button
                        key={station.stationId}
                        type="button"
                        className={`map-strip-pill ${isFocused ? "is-selected" : ""}`}
                        onMouseEnter={() => openTooltip(station.stationId)}
                        onMouseLeave={() => scheduleClose(station.stationId)}
                        onClick={() => flyToStation(station)}
                      >
                        <i className={`dot-${cloudTone}`} />
                        <span>{station.name}</span>
                        <small>{station.stationId}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="map-empty">
            <div className="map-empty-visual">
              <div>
                <LocateFixed size={22} />
              </div>
              <span />
              <span />
              <span />
            </div>
            <h2>No station locations configured</h2>
            <p>Stations appear here after an administrator adds verified latitude and longitude values.</p>
          </div>
        )}
      </div>
    </>
  );
}

export default MapPage;
