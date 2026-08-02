"use client";

import "maplibre-gl/dist/maplibre-gl.css";

// Type-only import: erased at compile time, so it gives full typing without
// pulling MapLibre (which touches `window` at module scope) into the server
// bundle. The runtime import happens dynamically inside the effect.
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  MapLayerMouseEvent,
} from "maplibre-gl";
import { useCallback, useEffect, useRef } from "react";

import { ISSUE_LABELS, STATUS_LABELS } from "@/lib/format";
import {
  BANGALORE,
  BASEMAPS,
  HOTSPOT_SOURCE_ID,
  LAYERS,
  SOURCE_ID,
  WARD_FETCH_ZOOM,
  WARD_MIN_ZOOM,
  WARD_SOURCE_ID,
  ZONE_SOURCE_ID,
  type BoundaryCollection,
  type Bounds,
  type FeatureCollection,
  type HotspotCollection,
  type MapFeatureProperties,
} from "@/lib/map";

/**
 * The map. Deliberately imperative: MapLibre owns its canvas and its render
 * loop, so React's job is to create it once and push data in — not to
 * re-render it.
 */
export function MapView({
  data,
  hotspots,
  showHotspots,
  zones,
  wards,
  initialBounds,
  onNeedWards,
  focus,
  theme,
  selectedId,
  onSelect,
}: {
  data: FeatureCollection;
  hotspots: HotspotCollection;
  showHotspots: boolean;
  zones: BoundaryCollection;
  wards: BoundaryCollection;
  /** Extent of the ward set; the map frames itself on it once, on arrival. */
  initialBounds: Bounds | null;
  /** Called the first time the map zooms in far enough to need ward outlines. */
  onNeedWards: () => void;
  /** Coordinates to fly to, with a token so repeat clicks re-trigger. */
  focus: { center: [number, number]; token: number } | null;
  theme: "light" | "dark";
  selectedId: string | null;
  onSelect: (trackingId: string | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  // Long-lived MapLibre listeners read through refs so they never need
  // re-registering when props change. Updated in an effect, not during render.
  const dataRef = useRef(data);
  const hotspotsRef = useRef(hotspots);
  const showHotspotsRef = useRef(showHotspots);
  const zonesRef = useRef(zones);
  const wardsRef = useRef(wards);
  const themeRef = useRef(theme);
  const onNeedWardsRef = useRef(onNeedWards);
  const selectedIdRef = useRef(selectedId);
  const onSelectRef = useRef(onSelect);

  const initialBoundsRef = useRef(initialBounds);

  // Framing is a one-time action, not a synced value: re-applying it would
  // yank the map back every time the extent request resolved.
  const framedRef = useRef(false);

  /**
   * 2.3 — open framed on the Greater Bengaluru area.
   *
   * `fitBounds` rather than a fixed centre and zoom, because the right zoom
   * depends on the viewport: the same city needs a very different zoom in a
   * desktop rail-and-map layout than on a phone.
   *
   * Called from two places on purpose. The map is created inside an async
   * effect (it waits on a dynamic import), so the extent request can resolve
   * either side of it — whichever happens second does the framing, and
   * `framedRef` makes sure it happens exactly once. Driving it only from the
   * effect meant the map opened un-framed whenever the network won that race,
   * which is most of the time on a warm cache.
   *
   * Deliberately no `maxBounds`. The framing is a starting point, not a fence:
   * a report near the city edge is easier to place with its surroundings
   * visible.
   */
  const frameToWards = useCallback((bounds: Bounds | null) => {
    const map = mapRef.current;
    if (!map || !bounds || framedRef.current) return;
    framedRef.current = true;
    map.fitBounds(bounds, {
      // Keeps the outer wards clear of the rail edge and the map controls.
      padding: { top: 32, bottom: 32, left: 24, right: 24 },
      // Instant: this is the opening view, not a movement to watch.
      duration: 0,
    });
  }, []);

  useEffect(() => {
    dataRef.current = data;
    hotspotsRef.current = hotspots;
    showHotspotsRef.current = showHotspots;
    zonesRef.current = zones;
    wardsRef.current = wards;
    initialBoundsRef.current = initialBounds;
    themeRef.current = theme;
    onNeedWardsRef.current = onNeedWards;
    selectedIdRef.current = selectedId;
    onSelectRef.current = onSelect;
  });

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const maplibre = await import("maplibre-gl");
      if (cancelled || !containerRef.current) return;

      /**
       * MapLibre parses vector tiles in a module web worker whose file imports
       * a sibling chunk. Turbopack does not resolve that URL, so the worker
       * never starts — the style then never finishes loading and the map
       * renders nothing at all, silently (no console or `error` event).
       *
       * Pointing at self-hosted copies fixes it. `scripts/sync-maplibre.mjs`
       * keeps `public/maplibre/` in step with the installed version.
       */
      maplibre.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

      // A WebGL canvas screenshots blank unless the drawing buffer is kept,
      // which costs performance — so it is opt-in via ?snapshot=1 and used
      // only when capturing images of the map.
      const snapshotMode =
        new URLSearchParams(window.location.search).get("snapshot") === "1";

      const map = new maplibre.Map({
        container: containerRef.current,
        style: BASEMAPS[theme],
        center: BANGALORE.center,
        zoom: BANGALORE.zoom,
        attributionControl: { compact: true },
        // v6 moved WebGL context options under canvasContextAttributes.
        canvasContextAttributes: { preserveDrawingBuffer: snapshotMode },
      });
      mapRef.current = map;

      if (process.env.NODE_ENV !== "production") {
        // Lets end-to-end tests assert on real map state (tiles loaded,
        // rendered features) instead of guessing from pixels.
        const w = window as unknown as {
          __ugisMap?: MapLibreMap;
          __maplibre?: typeof maplibre;
        };
        w.__ugisMap = map;
        w.__maplibre = maplibre;
      }

      map.addControl(
        new maplibre.NavigationControl({ showCompass: false }),
        "bottom-right",
      );
      map.addControl(
        new maplibre.GeolocateControl({
          positionOptions: { enableHighAccuracy: true },
        }),
        "bottom-right",
      );

      const popup = new maplibre.Popup({
        closeButton: true,
        closeOnClick: false,
        maxWidth: "260px",
        className: "ugis-popup",
      });

      /**
       * Sources and layers belong to the style, so they must be recreated every
       * time a style loads — including after a theme swap.
       */
      const install = () => {
        if (map.getSource(SOURCE_ID)) return;

        /**
         * 2.3 — zone and ward outlines.
         *
         * Added first, and anchored *beneath the basemap's own label layers*
         * rather than on top of the whole style. Appending them like the data
         * layers would draw administrative hairlines over street names, and
         * put them above the hotspot rings they are meant to sit behind.
         */
        const firstSymbolId = map
          .getStyle()
          .layers?.find((layer) => layer.type === "symbol")?.id;

        // Light basemap gets a darker line, dark basemap a lighter one; the
        // same grey on both would vanish into one of them. Shifted cool so it
        // separates from CARTO's neutral-grey road network.
        const boundaryColor = themeRef.current === "dark" ? "#94a7c9" : "#4d5f80";

        map.addSource(ZONE_SOURCE_ID, {
          type: "geojson",
          data: zonesRef.current,
        });

        // Wards start empty and are filled in once the map zooms far enough in
        // to draw them — see the zoom handler below.
        map.addSource(WARD_SOURCE_ID, {
          type: "geojson",
          data: wardsRef.current,
        });

        map.addLayer(
          {
            id: LAYERS.wardOutline,
            type: "line",
            source: WARD_SOURCE_ID,
            minzoom: WARD_MIN_ZOOM,
            layout: {
              // Dashes are what make these read as administrative edges rather
              // than another road. Solid grey hairlines over CARTO's grey
              // street network are genuinely hard to tell apart.
              "line-cap": "butt",
              "line-join": "round",
            },
            paint: {
              "line-dasharray": [3, 2],
              "line-color": boundaryColor,
              /*
               * Constant width, deliberately.
               *
               * MapLibre scales `line-dasharray` *by the line width*, so a
               * zoom-interpolated width resizes the dash pattern continuously
               * and re-rasterises it per zoom level. At the 0.6 px end that
               * left ~1.5 px dashes with ~1.2 px gaps, which renders as a
               * broken, patchy line rather than a dashed one. Holding the
               * width fixed keeps the pattern stable; visibility is handled by
               * opacity instead, which interpolates cleanly.
               */
              "line-width": 1.1,
              // Fades in across a zoom rather than snapping on, so crossing the
              // threshold reads as detail arriving instead of a layer blinking.
              "line-opacity": [
                "interpolate",
                ["linear"],
                ["zoom"],
                WARD_MIN_ZOOM, 0,
                12.6, 0.6,
              ],
            },
          },
          firstSymbolId,
        );

        map.addLayer(
          {
            id: LAYERS.zoneOutline,
            type: "line",
            source: ZONE_SOURCE_ID,
            paint: {
              "line-color": boundaryColor,
              "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1, 12, 1.6, 16, 2.4],
              // Eases off once wards are drawn so the two do not read as equals.
              "line-opacity": [
                "interpolate",
                ["linear"],
                ["zoom"],
                8, 0.6,
                12, 0.55,
                14, 0.4,
              ],
            },
          },
          firstSymbolId,
        );

        map.addSource(SOURCE_ID, {
          type: "geojson",
          data: dataRef.current,
          cluster: true,
          // Stop clustering once streets are legible so individual reports
          // become addressable at neighbourhood zoom.
          clusterMaxZoom: 14,
          clusterRadius: 55,
        });

        // Hotspot glow — strongest zoomed out, faded once clusters and points
        // carry the detail.
        map.addLayer({
          id: LAYERS.heat,
          type: "heatmap",
          source: SOURCE_ID,
          maxzoom: 15,
          paint: {
            "heatmap-weight": 1,
            "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 8, 1, 15, 3],
            "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 8, 20, 15, 45],
            "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 12, 0.7, 15, 0],
            "heatmap-color": [
              "interpolate",
              ["linear"],
              ["heatmap-density"],
              0, "rgba(0,0,0,0)",
              0.2, "rgba(253,186,116,0.45)",
              0.45, "rgba(251,146,60,0.6)",
              0.7, "rgba(239,68,68,0.78)",
              1, "rgba(190,18,60,0.9)",
            ],
          },
        });

        /**
         * 2.4.3 — DBSCAN hotspots.
         *
         * Added before the cluster layers so a cluster bubble is drawn *inside*
         * its ring: the ring says "this is a computed hotspot", the bubble in
         * the middle already says how many. Stroke only, and wider than any
         * cluster bubble, so the two never read as the same thing.
         *
         * The ring is sized in pixels rather than to `radiusMeters`, because a
         * real hotspot is tens of metres across — true to scale it would be
         * under a pixel at city zoom, invisible exactly when it is being
         * looked for. The metre figure is shown in the rail instead.
         */
        map.addSource(HOTSPOT_SOURCE_ID, {
          type: "geojson",
          data: hotspotsRef.current,
        });

        map.addLayer({
          id: LAYERS.hotspotRing,
          type: "circle",
          source: HOTSPOT_SOURCE_ID,
          layout: {
            visibility: showHotspotsRef.current ? "visible" : "none",
          },
          paint: {
            "circle-color": "rgba(0,0,0,0)",
            "circle-radius": [
              "step",
              ["get", "reportCount"],
              26, 10,
              34, 30,
              44, 75,
              54,
            ],
            "circle-stroke-width": 2.5,
            "circle-stroke-color": "#f59e0b",
            "circle-stroke-opacity": 0.9,
          },
        });

        // Cluster bubbles: radius and colour step with the count so density
        // reads at a glance.
        map.addLayer({
          id: LAYERS.clusters,
          type: "circle",
          source: SOURCE_ID,
          filter: ["has", "point_count"],
          paint: {
            "circle-color": [
              "step",
              ["get", "point_count"],
              "#fb923c", 10,
              "#f97316", 30,
              "#ef4444", 75,
              "#be123c",
            ],
            "circle-radius": [
              "step",
              ["get", "point_count"],
              18, 10,
              24, 30,
              32, 75,
              40,
            ],
            "circle-opacity": 0.92,
            "circle-stroke-width": 5,
            "circle-stroke-color": "rgba(239,68,68,0.22)",
          },
        });

        map.addLayer({
          id: LAYERS.clusterCount,
          type: "symbol",
          source: SOURCE_ID,
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
            "text-size": 13,
          },
          paint: { "text-color": "#ffffff" },
        });

        map.addLayer({
          id: LAYERS.point,
          type: "circle",
          source: SOURCE_ID,
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": [
              "match",
              ["get", "status"],
              "RESOLVED", "#10b981",
              "IN_PROGRESS", "#3b82f6",
              "#ef4444",
            ],
            "circle-radius": selectedRadius(selectedIdRef.current),
            "circle-stroke-width": 2.5,
            "circle-stroke-color": "#ffffff",
          },
        });
      };

      map.on("load", install);
      // Fires after setStyle swaps the basemap.
      map.on("styledata", install);

      // Covers the case where the extent arrived before the map existed.
      map.on("load", () => frameToWards(initialBoundsRef.current));

      /**
       * Ward outlines are ~165 kB gzipped and invisible below
       * {@link WARD_MIN_ZOOM}, so they are not fetched until the map is on its
       * way there. Most visits never zoom in and never pay for them.
       */
      map.on("zoom", () => {
        if (map.getZoom() >= WARD_FETCH_ZOOM) onNeedWardsRef.current();
      });

      // A cluster zooms to the level where it breaks apart.
      map.on("click", LAYERS.clusters, (event: MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        const clusterId = feature?.properties?.cluster_id;
        if (typeof clusterId !== "number") return;

        const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
        if (!source) return;

        // v6 returns a promise; earlier versions took a callback.
        source
          .getClusterExpansionZoom(clusterId)
          .then((zoom) => {
            const geometry = feature?.geometry;
            if (geometry?.type !== "Point") return;
            map.easeTo({
              center: geometry.coordinates as [number, number],
              zoom,
              duration: 600,
            });
          })
          .catch(() => {
            // Cluster vanished between click and resolve (data refreshed).
          });
      });

      map.on("click", LAYERS.point, (event: MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        if (!feature || feature.geometry.type !== "Point") return;

        const props = feature.properties as unknown as MapFeatureProperties;
        popup
          .setLngLat(feature.geometry.coordinates as [number, number])
          .setHTML(popupHtml(props))
          .addTo(map);

        onSelectRef.current(props.trackingId);
      });

      // Clicking bare map clears the selection.
      map.on("click", (event) => {
        const hits = map.queryRenderedFeatures(event.point, {
          layers: [LAYERS.point, LAYERS.clusters],
        });
        if (hits.length === 0) {
          popup.remove();
          onSelectRef.current(null);
        }
      });

      for (const layer of [LAYERS.clusters, LAYERS.point]) {
        map.on("mouseenter", layer, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layer, () => {
          map.getCanvas().style.cursor = "";
        });
      }
    })();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Created once; theme and data are pushed in by the effects below rather
    // than tearing down and rebuilding the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Basemap follows the app theme; `styledata` reinstalls our layers after.
  useEffect(() => {
    mapRef.current?.setStyle(BASEMAPS[theme]);
  }, [theme]);

  useEffect(() => {
    const source = mapRef.current?.getSource(SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    source?.setData(data);
  }, [data]);

  useEffect(() => {
    const source = mapRef.current?.getSource(HOTSPOT_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    source?.setData(hotspots);
  }, [hotspots]);

  useEffect(() => {
    const source = mapRef.current?.getSource(ZONE_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    source?.setData(zones);
  }, [zones]);

  useEffect(() => {
    const source = mapRef.current?.getSource(WARD_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    source?.setData(wards);
  }, [wards]);

  useEffect(() => {
    frameToWards(initialBounds);
  }, [initialBounds, frameToWards]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getLayer(LAYERS.hotspotRing)) return;
    map.setLayoutProperty(
      LAYERS.hotspotRing,
      "visibility",
      showHotspots ? "visible" : "none",
    );
  }, [showHotspots]);

  // Keyed on the token, not the coordinates, so choosing the same hotspot
  // twice flies there again instead of doing nothing.
  useEffect(() => {
    if (!focus) return;
    mapRef.current?.easeTo({ center: focus.center, zoom: 16, duration: 800 });
  }, [focus?.token, focus]);

  // Enlarge the selected point and bring it into view.
  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getLayer(LAYERS.point)) return;

    map.setPaintProperty(
      LAYERS.point,
      "circle-radius",
      selectedRadius(selectedId),
    );

    if (!selectedId) return;
    const match = data.features.find(
      (f) => f.properties.trackingId === selectedId,
    );
    if (match) {
      map.easeTo({ center: match.geometry.coordinates, zoom: 15, duration: 700 });
    }
  }, [selectedId, data]);

  return (
    <div
      ref={containerRef}
      data-testid="map-canvas"
      role="application"
      aria-label="Map of reported civic issues"
      className="size-full"
    />
  );
}

/** Grows whichever point matches the current selection. */
function selectedRadius(selectedId: string | null) {
  return [
    "case",
    ["==", ["get", "trackingId"], selectedId ?? "__none__"],
    11,
    7,
  ] as unknown as number;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Popup contents (roadmap 2.1.3): photo, status, and a link to tracking. */
function popupHtml(props: MapFeatureProperties): string {
  const id = escapeHtml(props.trackingId);
  const address = props.addressText ? escapeHtml(props.addressText) : "";
  const thumb = props.thumbnailUrl
    ? `<img src="${escapeHtml(props.thumbnailUrl)}" alt="" class="ugis-popup-img" />`
    : "";

  return `${thumb}
    <p class="ugis-popup-id">${id}</p>
    <p class="ugis-popup-meta">${ISSUE_LABELS[props.issueType]} · ${STATUS_LABELS[props.status]}</p>
    ${address ? `<p class="ugis-popup-meta">${address}</p>` : ""}
    <a class="ugis-popup-link" href="/track/${id}">View report</a>`;
}
