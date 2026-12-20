"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { apiFetch } from "@/lib/api";
import type * as LeafletNS from "leaflet";
import "leaflet/dist/leaflet.css";

/**
 * One point as the map draws it. Labels arrive already translated from the
 * server page, because the material vocabulary and the messages live there and
 * a client component cannot be handed a formatting function.
 */
export type RecyclingMarker = {
  id: string;
  lat: number;
  lon: number;
  container: boolean;
  title: string;
  typeLabel: string;
  materials: string;
  href: string;
};

/**
 * Leaflet asks for one image per visible grid cell, so a tile host that cannot
 * be reached produces a burst of failures rather than one. Waiting for a few
 * keeps a single dropped tile — normal on a flaky connection — from replacing a
 * map that is otherwise fine.
 */
const TILE_FAILURES_BEFORE_GIVING_UP = 4;

type Site = Pick<RecyclingMarker, "lat" | "lon">;
type Area = { x: number; y: number; count: number };

function metres(a: Site, b: Site) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Try all orders of at most five nearest stops (120 permutations).
function shortest(start: Site, remaining: RecyclingMarker[]): { stops: RecyclingMarker[]; length: number } {
  if (!remaining.length) return { stops: [], length: 0 };
  return remaining.map((next) => {
    const tail = shortest(next, remaining.filter((item) => item !== next));
    return { stops: [next, ...tail.stops], length: metres(start, next) + tail.length };
  }).reduce((best, path) => path.length < best.length ? path : best);
}

/**
 * An illustration of the list beside it: every point drawn here is also
 * rendered as text, and that list is what screen reader users read, because a
 * Leaflet canvas cannot carry this information on its own.
 *
 * Not aria-hidden, though it was at first. Leaflet renders real focusable
 * controls inside the container — the zoom links and the attribution link — and
 * hiding their container from assistive tech while leaving them in the tab
 * order is the aria-hidden-focus violation axe flags. `inert` would fix the
 * tree at the cost of blocking mouse interaction too, which would leave a map
 * nobody can pan. So the container stays in the tree and gets a name.
 */
export function RecyclingPointsMap({
  markers,
  label,
  hint,
  materialsLabel,
  viewOnOsmLabel,
  tilesUnavailableLabel,
}: {
  markers: RecyclingMarker[];
  label: string;
  /** How to use the map, shown under it: click a dot, click then scroll. */
  hint: string;
  materialsLabel: string;
  viewOnOsmLabel: string;
  /** Shown over the map when the tile host cannot be reached. */
  tilesUnavailableLabel: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletNS.Map | null>(null);
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
  const en = useLocale() === "en";
  const [ready, setReady] = useState(false);
  const [areas, setAreas] = useState<Area[] | null>();
  const [showAreas, toggleAreas] = useState(true);
  const [origin, setOrigin] = useState("");
  const [gps, setGps] = useState<Site>();
  const [locating, setLocating] = useState(false);
  const [denied, setDenied] = useState(false);
  const [count, setCount] = useState(3);
  const route = useMemo(() => {
    const start = origin === "gps" ? gps : markers.find(m => m.id === origin);
    if (!start) return null;
    // Several bins can sit next to each other. Plan one visit per site,
    // while keeping every bin discoverable in the list and on the map.
    const nearby: RecyclingMarker[] = [];
    const sorted = [...markers].sort((a, b) => metres(start, a) - metres(start, b));
    for (const candidate of sorted) {
      if (origin !== "gps" && metres(start, candidate) < 50) continue;
      if (nearby.some(stop => metres(stop, candidate) < 50)) continue;
      nearby.push(candidate);
      if (nearby.length === count) break;
    }
    return { start, ...shortest(start, nearby) };
  }, [gps, origin, count, markers]);

  function locate() {
    setDenied(false);
    if (!navigator.geolocation) return setDenied(true);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setGps({ lat: coords.latitude, lon: coords.longitude });
      setOrigin("gps");
      setLocating(false);
    }, () => { setLocating(false); setDenied(true); }, { timeout: 10000, maximumAge: 60000 });
  }

  useEffect(() => {
    let cancelled = false;
    void apiFetch<Area[]>("/api/cleanup-reports/areas").then(result => {
      if (!cancelled) setAreas(result.ok && Array.isArray(result.data) ? result.data : null);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const map = mapRef.current;
    let cancelled = false;
    let group: LeafletNS.LayerGroup | undefined;
    void import("leaflet").then(({ default: L }) => {
      if (cancelled) return;
      group = L.layerGroup().addTo(map);
      if (showAreas) for (const cell of areas ?? []) {
        const { x, y, count } = cell;
        const tip = document.createElement("span");
        tip.textContent = count + (en ? " verified reports" : " báo cáo đã xác minh");
        L.rectangle([[y / 20, x / 20], [(y + 1) / 20, (x + 1) / 20]],
          { color: "#bd4823", fillColor: "#ec7336", fillOpacity: 0.24, weight: 2 })
          .bindTooltip(tip).addTo(group);
      }
    });
    return () => { cancelled = true; group?.remove(); };
  }, [areas, en, ready, showAreas]);

  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const map = mapRef.current;
    let cancelled = false;
    let group: LeafletNS.LayerGroup | undefined;
    void import("leaflet").then(({ default: L }) => {
      if (cancelled) return;
      const path = (route ? [route.start, ...route.stops] : markers)
        .map(({ lat, lon }): [number, number] => [lat, lon]);
      if (path.length) map.fitBounds(path, { padding: [40, 40], maxZoom: 15, animate: false });
      if (!route) return;
      const layer = L.layerGroup().addTo(map);
      group = layer;
      L.polyline(path, { color: "#064b39", weight: 4, dashArray: "7 7", className: "route-line" }).addTo(layer);
      path.forEach((site, i) => L.circleMarker(site, { radius: 12, color: "#fff", fillOpacity: 1, fillColor: "#115842" })
        .bindTooltip(i ? String(i) : (en ? "Start" : "Đi"), { permanent: true, direction: "top", offset: [0, -10] })
        .addTo(layer));
    });
    return () => { cancelled = true; group?.remove(); };
  }, [ready, route, markers, en]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current || mapRef.current) return;

      const map = L.map(containerRef.current, { scrollWheelZoom: false });
      mapRef.current = map;
      setReady(true);

      // Wheel zoom stays off until the map is clicked or focused, so scrolling
      // the page past it never turns into an accidental zoom; the hint under
      // the map says so.
      map.on("click focus", () => map.scrollWheelZoom.enable());
      map.on("blur mouseout", () => map.scrollWheelZoom.disable());

      const tiles = L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
          maxZoom: 19,
          // Required by the OpenStreetMap tile usage policy.
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        },
      ).addTo(map);

      /**
       * Without this the page degrades silently into an empty grey square, and
       * a reader has no way to tell a map that failed from a map with nothing
       * on it. Detaching the layer also stops Leaflet re-requesting tiles on
       * every pan and zoom, so an unreachable host cannot keep generating
       * failed requests for as long as the page is open. The markers, the point
       * list and the source note are all local, and stay.
       *
       * The condition is "no tile has ever arrived", not merely "some tiles
       * failed". A partly drawn map is still a usable map, and the failures
       * that produce one are exactly the transient kind this notice would be
       * wrong about.
       */
      let tileFailures = 0;
      let tilesDrawn = 0;

      tiles.on("tileload", () => {
        tilesDrawn += 1;
      });

      tiles.on("tileerror", () => {
        if (cancelled || tilesDrawn > 0) return;
        tileFailures += 1;
        if (tileFailures < TILE_FAILURES_BEFORE_GIVING_UP) return;

        tiles.off();
        map.removeLayer(tiles);
        setTilesUnavailable(true);
      });

      // A div icon instead of Leaflet's default PNG: bundlers rewrite the image
      // paths and silently break the marker. Containers are filled, unspecified
      // points are hollow, so the map makes the same distinction the list does.
      const dot = (container: boolean) =>
        L.divIcon({
          className: "",
          html: `<span style="display:block;width:18px;height:18px;border-radius:9999px;background:${
            container ? "#1F7A4D" : "#fff"
          };border:3px solid ${container ? "#fff" : "#1F7A4D"};box-shadow:0 2px 8px rgba(0,0,0,.35)"></span>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        });

      // Built as DOM nodes with textContent, never an HTML string: names and
      // operators are free text from OpenStreetMap. Spans rather than <p>, and
      // the link colour forced, because leaflet.css styles
      // `.leaflet-popup-content p` and `.leaflet-container a` more specifically
      // than a utility class.
      const popupContent = (m: RecyclingMarker) => {
        const root = document.createElement("div");
        root.className = "flex min-w-[11rem] max-w-[15rem] flex-col font-sans";

        const type = document.createElement("span");
        type.className =
          "text-[11px] font-semibold uppercase tracking-wider text-primary";
        type.textContent = m.typeLabel;

        const title = document.createElement("span");
        title.className =
          "mt-0.5 font-display text-sm font-bold text-ink [overflow-wrap:anywhere]";
        title.textContent = m.title;

        const materials = document.createElement("span");
        materials.className = "mt-1 text-xs leading-5 text-muted";
        materials.textContent = `${materialsLabel} ${m.materials}`;

        const link = document.createElement("a");
        link.href = m.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.className =
          "mt-1 inline-flex min-h-11 items-center text-sm font-semibold !text-primary hover:underline";
        link.textContent = `${viewOnOsmLabel} ↗`;

        const start = document.createElement("button");
        start.type = "button";
        start.className = "gc-action mt-1";
        start.textContent = en ? "Start here" : "Xuất phát từ đây";
        start.onclick = () => {
          setOrigin(m.id);
          setDenied(false);
          map.closePopup();
          document.getElementById("route")?.scrollIntoView({ block: "nearest" });
        };
        root.append(type, title, materials, start, link);
        return root;
      };

      for (const m of markers) {
        L.marker([m.lat, m.lon], {
          icon: dot(m.container),
          // The list under the map carries the same links in the tab order;
          // a tab stop per dot would only add noise for keyboard users.
          keyboard: false,
          title: m.title,
        })
          .bindPopup(() => popupContent(m), { maxWidth: 260 })
          .addTo(map);
      }

    })();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Points come from a committed snapshot and never change at runtime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    // The notice is a sibling of the Leaflet container rather than a child:
    // Leaflet owns the DOM inside the element it is handed, and React removing
    // a child from underneath it is how a map ends up half-initialised.
    <div id="map" className="grid min-w-0 items-start gap-5 lg:grid-cols-[1fr_21rem]">
    <div className="relative isolate min-w-0">
      <div
        ref={containerRef}
        role="group"
        aria-label={label}
        data-testid="recycling-map"
        className="h-80 w-full overflow-hidden rounded-2xl border border-edge bg-paper-2 sm:h-[27rem]"
      />
      {tilesUnavailable ? (
        <p
          // Polite, not assertive: the map is decorative next to the list, so
          // this should not interrupt whatever is being read.
          role="status"
          data-testid="recycling-map-tiles-unavailable"
          className="pointer-events-none absolute inset-x-3 top-3 z-[1000] rounded-md border border-edge bg-card/95 px-3 py-2 text-sm leading-6 text-muted shadow-eco-sm"
        >
          {tilesUnavailableLabel}
        </p>
      ) : null}
      <p
        data-testid="recycling-map-hint"
        className="mt-2 text-xs leading-5 text-muted"
      >
        {hint}
      </p>
      <label className="mt-2 flex min-h-11 items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={showAreas} onChange={event => toggleAreas(event.target.checked)} className="h-5 w-5 shrink-0 accent-warm-700"/>
        {en ? "Verified dumping areas" : "Vùng có báo cáo rác đã xác minh"}
        <span className="rounded-lg bg-warm-100 px-2 py-1 text-warm-900">{areas?.length ?? "–"}</span>
      </label>
      <p className="text-xs leading-5 text-muted">{areas === null
        ? (en ? "Report areas unavailable." : "Chưa tải được vùng báo cáo.")
        : (en ? "Orange cells cover about 5 km per side. Exact locations are private." : "Ô màu cam rộng khoảng 5 km. Vị trí cụ thể được giữ riêng tư.")}</p>
    </div>
    <section id="route" className="gc-panel min-w-0 space-y-4">
      <h2 className="font-display text-2xl font-bold tracking-tight">{en ? "Plan a route" : "Lập tuyến thu gom"}</h2>
      <label className="block text-sm font-semibold">{en ? "Starting point" : "Điểm xuất phát"}
        <select className="gc-input mt-2" value={origin} disabled={locating} onChange={event => { setDenied(false); setOrigin(event.target.value); }}>
          <option value="">{en ? "Choose a point" : "Chọn điểm trên bản đồ"}</option>
          {gps && <option value="gps">{en ? "My location" : "Vị trí của tôi"}</option>}
          {markers.map(m => <option key={m.id} value={m.id}>{m.title} · {m.materials}</option>)}
        </select>
      </label>
      <button type="button" className="gc-action w-full" disabled={locating} onClick={locate}>
        {locating ? "…" : en ? "Use my location" : "Dùng vị trí của tôi"}
      </button>
      {denied && <p role="alert" className="text-sm text-coral">{en ? "Location unavailable. Choose a point above." : "Chưa lấy được vị trí. Bạn có thể chọn điểm ở trên."}</p>}
      <label className="block text-sm font-semibold">{en ? "Nearby stops" : "Số điểm ghé gần nhất"} · {count}
        <input type="range" min="1" max="5" value={count} onChange={event => setCount(Number(event.target.value))} className="block h-10 w-full accent-primary"/>
      </label>
      {route && <div aria-live="polite" className="space-y-2">
        <p data-testid="route-length" className="font-display text-2xl font-bold text-primary">
          {(route.length < 1000 ? Math.round(route.length) + " m" : (route.length / 1000).toLocaleString(en ? "en-US" : "vi-VN", { maximumFractionDigits: 2 }) + " km")}
        </p>
        <ol className="list-decimal pl-5 text-sm font-semibold text-primary">
          {route.stops.map(m => <li key={m.id}><a className="block py-2 hover:underline" href={m.href} target="_blank" rel="noopener noreferrer">{m.title} ↗<span className="block text-xs font-normal text-muted">{m.materials}</span></a></li>)}
        </ol>
      </div>}
      <p className="text-xs leading-5 text-muted">{en ? "Bins within 50 m count as one stop. Distances are straight-line estimates. Check the roads and accepted items before leaving." : "Các thùng cách nhau dưới 50 m được tính là một điểm dừng. Khoảng cách tính theo đường thẳng. Hãy kiểm tra đường đi và vật liệu được nhận trước khi đến."}</p>
    </section>
    </div>
  );
}
