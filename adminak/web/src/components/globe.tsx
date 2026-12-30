import { useEffect, useRef, useState } from "react";
import { House, Minus, Orbit, Plus } from "lucide-react";
import type { GeoJSONSource, Map as MapLibreMap, Marker, RasterSourceSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-csp-worker.js?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { timeAgo } from "@shared/format";
import type { SiteHome, SiteLocation } from "../lib/site";
import { useResolvedTheme } from "../lib/theme";
import { cn } from "../lib/utils";

/** The whole globe, as large as fits. */
const homeView = (width: number) => ({ center: [-50, 36] as [number, number], zoom: width < 640 ? 1 : 1.7 });
/** Keeps the globe clear of the list that floats over the left side on wide screens. */
const listPadding = (width: number) => ({ top: 0, right: 0, bottom: 0, left: width >= 900 ? 316 : 0 });
const SUBDOMAINS = ["a", "b", "c", "d"];

/** Map colours as plain hex: the map engine can't read CSS variables or oklch(). */
const LOOK = {
  light: { base: "voyager_nolabels", labels: "voyager_only_labels", sea: "#f3f1ee", line: "#bb5c22", saturation: -0.25, contrast: 0.12 },
  dark: { base: "dark_nolabels", labels: "dark_only_labels", sea: "#171310", line: "#ea8751", saturation: 0, contrast: 0 },
  crt: { base: "dark_nolabels", labels: "dark_only_labels", sea: "#0d160a", line: "#a7e08e", saturation: 0, contrast: 0 },
};

const count = (value: number) => new Intl.NumberFormat("en-US", { notation: value >= 10_000 ? "compact" : "standard" }).format(value);
const keyOf = (l: SiteLocation) => [l.country, l.region, l.city, l.latitude.toFixed(4), l.longitude.toFixed(4)].join("::");
const placeOf = (l: SiteLocation) => l.city || l.region || "Unknown";
const onMap = (l: SiteLocation) => Number.isFinite(l.latitude) && Number.isFinite(l.longitude) && Math.abs(l.latitude) <= 90 && Math.abs(l.longitude) <= 180;

async function loadMapLibre() {
  const { default: maplibregl } = await import("maplibre-gl/dist/maplibre-gl-csp.js");
  maplibregl.setWorkerUrl(workerUrl);
  return maplibregl;
}

/** Great-circle line between two [lon, lat] points. */
function arc(a: [number, number], b: [number, number], steps = 64): [number, number][] {
  const rad = Math.PI / 180;
  const [l1, p1, l2, p2] = [a[0] * rad, a[1] * rad, b[0] * rad, b[1] * rad];
  const d = 2 * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2));
  if (d === 0) return [a, b];
  return Array.from({ length: steps + 1 }, (_, i) => {
    const from = Math.sin((1 - i / steps) * d) / Math.sin(d);
    const to = Math.sin((i / steps) * d) / Math.sin(d);
    const x = from * Math.cos(p1) * Math.cos(l1) + to * Math.cos(p2) * Math.cos(l2);
    const y = from * Math.cos(p1) * Math.sin(l1) + to * Math.cos(p2) * Math.sin(l2);
    const z = from * Math.sin(p1) + to * Math.sin(p2);
    return [Math.atan2(y, x) / rad, Math.atan2(z, Math.hypot(x, y)) / rad];
  });
}

function arcs(locations: SiteLocation[], home: SiteHome | null) {
  return {
    type: "FeatureCollection" as const,
    features: (home ? locations : []).map((l) => ({
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: arc([l.longitude, l.latitude], [home!.longitude, home!.latitude]) },
    })),
  };
}

/** Markers are built from text nodes only: place names come from visitors' requests and must never be parsed as HTML. */
function node(className: string, text?: string, children: HTMLElement[] = []) {
  const el = document.createElement("div");
  el.className = className;
  if (text !== undefined) el.textContent = text;
  el.append(...children);
  return el;
}

function markerElement(l: SiteLocation, share: string, onClick: () => void) {
  const row = (label: string, value: string) => node("gm-row", undefined, [node("gm-key", label), node("gm-value", value)]);
  const root = node("gm", undefined, [
    node("gm-pulse"),
    node("gm-dot"),
    node("gm-tag", `${l.country || "??"} · ${count(l.visits)}`),
    node("gm-card", undefined, [
      node("gm-name", placeOf(l)),
      node("gm-big", `${count(l.visits)} pageviews · ${share}%`),
      row("Unique visitors", count(l.uniqueVisitors)),
      row("Recent pageviews", count(l.recentVisits)),
      row("Last seen", timeAgo(l.lastSeenAt)),
    ]),
  ]);
  root.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return root;
}

/** Where visitors are, on a globe you can spin and zoom to street level. */
export function VisitorGlobe({ locations, home }: { locations: SiteLocation[]; home: SiteHome | null }) {
  const theme = useResolvedTheme();
  // A new theme needs new tiles, so the map starts over with it.
  return <Globe key={theme} look={LOOK[theme]} locations={locations.filter(onMap)} home={home} />;
}

function Globe({ look, locations, home }: { look: (typeof LOOK)["light"]; locations: SiteLocation[]; home: SiteHome | null }) {
  const stage = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const markers = useRef(new Map<string, { marker: Marker; el: HTMLElement }>());
  const reducedMotion = useRef(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [spin, setSpin] = useState(!reducedMotion.current);
  // The spin restarts the camera four times a second, which would cut any other movement short: it waits after each one.
  const lastTouch = useRef(0);
  const pauseSpin = () => (lastTouch.current = Date.now());
  const [status, setStatus] = useState<string | null>("Loading the map…");
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => {
    let map: MapLibreMap | undefined;
    let cancelled = false;
    let observer: ResizeObserver | undefined;
    void (async () => {
      const maplibregl = await loadMapLibre().catch(() => null);
      if (cancelled || !stage.current) return;
      if (!maplibregl) return setStatus("The map couldn't load.");
      const tiles = (layer: string): RasterSourceSpecification => ({
        type: "raster",
        tiles: SUBDOMAINS.map((s) => `https://${s}.basemaps.cartocdn.com/rastertiles/${layer}/{z}/{x}/{y}@2x.png`),
        tileSize: 256,
        maxzoom: 19,
      });
      try {
        map = new maplibregl.Map({
          container: stage.current,
          style: {
            version: 8,
            projection: { type: "globe" },
            sources: {
              base: { ...tiles(look.base), attribution: "© CARTO © OpenStreetMap" },
              labels: tiles(look.labels),
              arcs: { type: "geojson", data: arcs([], null) },
            },
            layers: [
              { id: "sea", type: "background", paint: { "background-color": look.sea } },
              { id: "base", type: "raster", source: "base", paint: { "raster-saturation": look.saturation, "raster-contrast": look.contrast } },
              { id: "labels", type: "raster", source: "labels", paint: { "raster-opacity": ["interpolate", ["linear"], ["zoom"], 3.5, 0, 5.5, 0.9] } },
              {
                id: "arcs",
                type: "line",
                source: "arcs",
                paint: { "line-color": look.line, "line-width": 1, "line-dasharray": [1.5, 2.2], "line-opacity": ["interpolate", ["linear"], ["zoom"], 3.5, 0.45, 5.5, 0] },
              },
            ],
          },
          ...homeView(stage.current.clientWidth),
          minZoom: 0.8,
          maxZoom: 18.5,
          attributionControl: { compact: true },
          // On a phone one finger scrolls the page and two move the map; otherwise the map traps the scroll.
          cooperativeGestures: window.matchMedia("(pointer: coarse)").matches,
        });
      } catch {
        return setStatus("This browser can't draw the map.");
      }
      const ready = map;
      ready.on("load", () => {
        if (cancelled) return;
        setStatus(null);
        setMap(ready);
      });
      ready.on("error", () => setStatus((s) => (s ? "Map tiles are unreachable." : s)));
      for (const event of ["mousedown", "touchstart", "wheel"] as const) ready.on(event, pauseSpin);
      observer = new ResizeObserver(([entry]) => {
        ready.resize();
        // Setting padding stops a running animation, so only when it changes.
        const padding = listPadding(entry!.contentRect.width);
        if (ready.getPadding().left !== padding.left) ready.setPadding(padding);
      });
      observer.observe(stage.current);
    })();
    return () => {
      cancelled = true;
      observer?.disconnect();
      map?.remove();
    };
  }, [look]);

  useEffect(() => {
    if (!map || !spin) return;
    const timer = window.setInterval(() => {
      if (document.hidden || map.getZoom() > 3.2 || Date.now() - lastTouch.current < 3500) return;
      const center = map.getCenter();
      center.lng += 0.45;
      map.easeTo({ center, duration: 240, easing: (n) => n });
    }, 240);
    return () => window.clearInterval(timer);
  }, [map, spin]);

  const flyTo = (l: SiteLocation, zoom: number) => {
    setFocus(keyOf(l));
    pauseSpin();
    map?.flyTo({ center: [l.longitude, l.latitude], zoom, duration: 1800, curve: 1.6 });
  };
  const fly = useRef(flyTo);
  fly.current = flyTo;

  useEffect(() => {
    if (!map) return;
    const placed = markers.current;
    let cancelled = false;
    void loadMapLibre().then((maplibregl) => {
      if (cancelled) return;
      const total = Math.max(1, locations.reduce((sum, l) => sum + l.visits, 0));
      for (const l of locations) {
        const el = markerElement(l, ((l.visits / total) * 100).toFixed(1), () => fly.current(l, Math.max(map.getZoom() + 2.2, 6)));
        placed.set(keyOf(l), { el, marker: new maplibregl.Marker({ element: el }).setLngLat([l.longitude, l.latitude]).addTo(map) });
      }
      if (home) {
        const el = node("gm-home", undefined, [node("gm-home-mark"), node("gm-tag", home.name)]);
        placed.set("home", { el, marker: new maplibregl.Marker({ element: el }).setLngLat([home.longitude, home.latitude]).addTo(map) });
      }
      map.getSource<GeoJSONSource>("arcs")?.setData(arcs(locations, home));
    });
    return () => {
      cancelled = true;
      for (const { marker } of placed.values()) marker.remove();
      placed.clear();
    };
    // `locations` is a fresh array on every render; its content is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, JSON.stringify(locations), home?.name]);

  const zoomBy = (levels: number) => {
    pauseSpin();
    map?.zoomTo(map.getZoom() + levels, { duration: 600 });
  };

  const max = Math.max(1, ...locations.map((l) => l.visits));
  const button = "grid size-9 place-items-center rounded-xl border";
  const control = cn(button, "border-line bg-surface/90 text-ink-2 backdrop-blur hover:text-ink");
  return (
    <div className="relative">
      <div className="relative h-[380px] bg-surface-2 sm:h-[560px]">
        <div ref={stage} className="visitor-map absolute! inset-0" onKeyDown={pauseSpin} role="img" aria-label={`Map of visitors in ${locations.length} place${locations.length === 1 ? "" : "s"}`} />
        {status ? <p className="pointer-events-none absolute inset-0 grid place-items-center text-[13px] text-muted">{status}</p> : null}
        <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5">
          <button type="button" className={control} aria-label="Zoom in" onClick={() => zoomBy(1.4)}>
            <Plus className="size-4" aria-hidden />
          </button>
          <button type="button" className={control} aria-label="Zoom out" onClick={() => zoomBy(-1.4)}>
            <Minus className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            className={control}
            aria-label="Reset the view"
            onClick={() => {
              setFocus(null);
              pauseSpin();
              map?.flyTo({ ...homeView(stage.current?.clientWidth ?? 0), duration: 1600 });
            }}
          >
            <House className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            className={spin ? cn(button, "border-transparent bg-primary text-primary-ink") : control}
            aria-label="Spin the globe"
            aria-pressed={spin}
            onClick={() => {
              lastTouch.current = 0;
              setSpin(!spin);
            }}
          >
            <Orbit className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <div className="border-t border-line sm:absolute sm:bottom-4 sm:left-4 sm:z-10 sm:w-[300px] sm:rounded-2xl sm:border sm:bg-surface/90 sm:backdrop-blur">
        <h2 className="eyebrow px-4 pt-3.5 pb-2">Pageviews by location</h2>
        {locations.length === 0 ? (
          <p className="px-4 pb-4 text-[13px] text-muted">No locations in this range.</p>
        ) : (
          <ul className="pb-2">
            {locations.slice(0, 8).map((l) => {
              const key = keyOf(l);
              const hover = (on: boolean) => markers.current.get(key)?.el.classList.toggle("hot", on);
              return (
                <li key={key}>
                  <button
                    type="button"
                    aria-pressed={focus === key}
                    className={cn("grid w-full grid-cols-[26px_1fr_56px_36px] items-center gap-2.5 px-4 py-1.5 text-left text-[13px] hover:bg-surface-2", focus === key && "bg-surface-2")}
                    onClick={() => flyTo(l, 5.2)}
                    onMouseEnter={() => hover(true)}
                    onMouseLeave={() => hover(false)}
                  >
                    <span className="font-mono text-[11px] text-muted">{l.country || "—"}</span>
                    <span className="truncate text-ink-2">{placeOf(l)}</span>
                    <span className="h-1.5 rounded-full bg-surface-2" aria-hidden>
                      <span className="block h-full rounded-full bg-series" style={{ width: `${Math.max(5, (l.visits / max) * 100)}%` }} />
                    </span>
                    <span className="tabular text-right font-medium text-ink">{count(l.visits)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
