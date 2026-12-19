"use client";

import { useEffect, useRef, useState } from "react";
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

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current || mapRef.current) return;

      const map = L.map(containerRef.current, { scrollWheelZoom: false });
      mapRef.current = map;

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

        root.append(type, title, materials, link);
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

      if (markers.length > 0) {
        map.fitBounds(
          L.latLngBounds(markers.map((m) => [m.lat, m.lon] as [number, number])),
          { padding: [40, 40], maxZoom: 14 },
        );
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
    <div className="relative min-w-0">
      <div
        ref={containerRef}
        role="group"
        aria-label={label}
        data-testid="recycling-map"
        className="h-80 w-full overflow-hidden rounded-md border border-edge bg-paper-2 sm:h-96"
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
    </div>
  );
}
