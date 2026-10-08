"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import { useRouter } from "next/navigation";
// Type-only import: erased at compile time, so it gives full typing without
// pulling MapLibre (which touches `window` at module scope) into the server
// bundle. The runtime import happens dynamically inside the effect.
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  MapLayerMouseEvent,
  StyleSpecification,
} from "maplibre-gl";
import { useCallback, useEffect, useRef } from "react";

import { ALL_ISSUE_TYPES, ISSUE_STYLES, issueIconSvg } from "@/lib/issueStyle";
import {
  BANGALORE,
  BASEMAPS,
  INDIA_MAX_BOUNDS,
  INDIA_MIN_ZOOM,
  LAYERS,
  SOURCE_ID,
  WARD_FETCH_ZOOM,
  WARD_MIN_ZOOM,
  WARD_SOURCE_ID,
  ZONE_SOURCE_ID,
  type BoundaryCollection,
  type Bounds,
  type FeatureCollection,
  type MapCamera,
  type MapFeatureProperties,
} from "@/lib/map";

type InitialFocus = {
  center: [number, number];
  zoom: number;
};

/**
 * The map. Deliberately imperative: MapLibre owns its canvas and its render
 * loop, so React's job is to create it once and push data in — not to
 * re-render it.
 */
export function MapView({
  data,
  zones,
  wards,
  initialBounds,
  initialCamera,
  onNeedWards,
  onViewportChange,
  onCameraChange,
  theme,
  selectedId,
  onSelect,
}: {
  data: FeatureCollection;
  zones: BoundaryCollection;
  wards: BoundaryCollection;
  /** Extent of the ward set; the map frames itself on it once, on arrival. */
  initialBounds: Bounds | null;
  /**
   * An exact camera to open on, restored from a previous visit. Takes the place
   * of `initialBounds` framing when present, so the view never re-fits.
   */
  initialCamera: MapCamera | null;
  /** Called the first time the map zooms in far enough to need ward outlines. */
  onNeedWards: () => void;
  /** Called after the map settles so report data can be fetched for the visible box only. */
  onViewportChange: (bounds: Bounds) => void;
  /** Called after the map settles with the exact camera, for cross-navigation restore. */
  onCameraChange: (camera: MapCamera) => void;
  theme: "light" | "dark";
  selectedId: string | null;
  onSelect: (trackingId: string | null) => void;
}) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  // Long-lived MapLibre listeners read through refs so they never need
  // re-registering when props change. Updated in an effect, not during render.
  const dataRef = useRef(data);
  const zonesRef = useRef(zones);
  const wardsRef = useRef(wards);
  const themeRef = useRef(theme);
  const onNeedWardsRef = useRef(onNeedWards);
  const onViewportChangeRef = useRef(onViewportChange);
  const onCameraChangeRef = useRef(onCameraChange);
  // Read once at map creation; never re-applied, so it lives outside the sync effect.
  const initialCameraRef = useRef(initialCamera);
  const selectedIdRef = useRef(selectedId);
  const onSelectRef = useRef(onSelect);
  const routerRef = useRef(router);

  const initialBoundsRef = useRef(initialBounds);
  const fallbackStyleRef = useRef(false);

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
   * The map itself is fenced to India, while the opening frame still follows
   * the Bengaluru ward extent.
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
    zonesRef.current = zones;
    wardsRef.current = wards;
    initialBoundsRef.current = initialBounds;
    themeRef.current = theme;
    onNeedWardsRef.current = onNeedWards;
    onViewportChangeRef.current = onViewportChange;
    onCameraChangeRef.current = onCameraChange;
    selectedIdRef.current = selectedId;
    onSelectRef.current = onSelect;
    routerRef.current = router;
  });

  useEffect(() => {
    let cancelled = false;
    // Effect-scoped so the cleanup can clear it: the map is created inside the
    // async IIFE below, but a pending debounce has to be cancelled from here.
    let viewportTimer: ReturnType<typeof setTimeout> | undefined;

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
      const initialFocus = readInitialFocus();
      // A deep link (?lat/lng) wins; otherwise restore the camera from a
      // previous visit. Either one bypasses the one-time ward-extent framing.
      const restoreCamera = initialFocus ? null : initialCameraRef.current;
      if (initialFocus || restoreCamera) framedRef.current = true;

      const map = new maplibre.Map({
        container: containerRef.current,
        style: mapStyle(theme, fallbackStyleRef.current),
        center: initialFocus?.center ?? restoreCamera?.center ?? BANGALORE.center,
        zoom: initialFocus?.zoom ?? restoreCamera?.zoom ?? BANGALORE.zoom,
        bearing: restoreCamera?.bearing ?? 0,
        pitch: restoreCamera?.pitch ?? 0,
        maxBounds: INDIA_MAX_BOUNDS,
        minZoom: INDIA_MIN_ZOOM,
        attributionControl: { compact: true },
        // v6 moved WebGL context options under canvasContextAttributes.
        canvasContextAttributes: { preserveDrawingBuffer: snapshotMode },
      });
      mapRef.current = map;

      map.on("error", (event) => {
        const message = String(event.error?.message ?? event.error ?? "");
        if (!message.includes("basemaps.cartocdn.com") || fallbackStyleRef.current) {
          return;
        }

        fallbackStyleRef.current = true;
        map.setStyle(mapStyle(themeRef.current, true));
      });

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

      /**
       * Sources and layers belong to the style, so they must be recreated every
       * time a style loads — including after a theme swap.
       */
      /*
       * Rasterised once; `setStyle` drops registered images, so install()
       * re-adds them from these on every style load.
       *
       * Failure here must never take the map down with it. An earlier version
       * let the rejection escape, which skipped every `addLayer` below it and
       * produced a fully blank map — no reports, no boundaries, no error a
       * user could see. Without icons the pins still carry their type in the
       * fill colour, which is a far smaller loss.
       */
      let iconBitmaps: [string, ImageData][] = [];
      try {
        iconBitmaps = await loadIssueIcons();
      } catch (err) {
        console.warn("Issue-type icons unavailable; pins fall back to colour", err);
      }
      if (cancelled) return;

      /*
       * `styledata` fires repeatedly and at points where the style is only
       * partly rebuilt, so a single "have we installed yet?" flag is not
       * enough — whichever source it keys on can disagree with the others,
       * and the re-run then throws partway through and leaves the style half
       * built (`Source "zones" already exists`, and no report pins after it).
       *
       * Making each addition individually idempotent removes the question
       * entirely: whatever survived a reload is left alone, whatever did not
       * is recreated.
       */
      type SourceSpec = Parameters<typeof map.addSource>[1];
      type LayerSpec = Parameters<typeof map.addLayer>[0];

      const ensureSource = (id: string, spec: SourceSpec) => {
        if (!map.getSource(id)) map.addSource(id, spec);
      };
      const ensureLayer = (spec: LayerSpec, before?: string) => {
        if (!map.getLayer(spec.id)) map.addLayer(spec, before);
      };

      const install = () => {
        for (const [id, bitmap] of iconBitmaps) {
          if (!map.hasImage(id)) map.addImage(id, bitmap);
        }

        /**
         * 2.3 — zone and ward outlines.
         *
         * Added first, and anchored *beneath the basemap's own label layers*
         * rather than on top of the whole style. Appending them like the data
         * layers would draw administrative hairlines over street names, and
         * put them above the reports they are meant to sit behind.
         */
        const firstSymbolId = map
          .getStyle()
          .layers?.find((layer) => layer.type === "symbol")?.id;

        // Light basemap gets a darker line, dark basemap a lighter one; the
        // same grey on both would vanish into one of them. Shifted cool so it
        // separates from CARTO's neutral-grey road network.
        const boundaryColor = themeRef.current === "dark" ? "#bfdbfe" : "#42526f";
        const boundaryHalo = themeRef.current === "dark"
          ? "rgba(2, 6, 23, 0.9)"
          : "rgba(255, 255, 255, 0.78)";

        ensureSource(ZONE_SOURCE_ID, {
          type: "geojson",
          data: zonesRef.current,
        });

        // Wards start empty and are filled in once the map zooms far enough in
        // to draw them — see the zoom handler below.
        ensureSource(WARD_SOURCE_ID, {
          type: "geojson",
          data: wardsRef.current,
        });

        ensureLayer(
          {
            id: LAYERS.wardHalo,
            type: "line",
            source: WARD_SOURCE_ID,
            minzoom: WARD_MIN_ZOOM,
            layout: {
              "line-cap": "butt",
              "line-join": "round",
            },
            paint: {
              "line-dasharray": [3, 2],
              "line-color": boundaryHalo,
              "line-width": 3,
              "line-opacity": [
                "interpolate",
                ["linear"],
                ["zoom"],
                WARD_MIN_ZOOM, 0,
                12.6, 0.75,
              ],
            },
          },
          firstSymbolId,
        );

        ensureLayer(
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
              "line-width": themeRef.current === "dark" ? 1.45 : 1.15,
              // Fades in across a zoom rather than snapping on, so crossing the
              // threshold reads as detail arriving instead of a layer blinking.
              "line-opacity": [
                "interpolate",
                ["linear"],
                ["zoom"],
                WARD_MIN_ZOOM, 0,
                12.6, themeRef.current === "dark" ? 0.95 : 0.72,
              ],
            },
          },
          firstSymbolId,
        );

        ensureLayer(
          {
            id: LAYERS.zoneHalo,
            type: "line",
            source: ZONE_SOURCE_ID,
            paint: {
              "line-color": boundaryHalo,
              "line-width": ["interpolate", ["linear"], ["zoom"], 8, 3, 12, 4.2, 16, 5.2],
              "line-opacity": [
                "interpolate",
                ["linear"],
                ["zoom"],
                8, themeRef.current === "dark" ? 0.65 : 0.45,
                14, themeRef.current === "dark" ? 0.45 : 0.3,
              ],
            },
          },
          firstSymbolId,
        );

        ensureLayer(
          {
            id: LAYERS.zoneOutline,
            type: "line",
            source: ZONE_SOURCE_ID,
            paint: {
              "line-color": boundaryColor,
              "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.35, 12, 2, 16, 2.8],
              // Eases off once wards are drawn so the two do not read as equals.
              "line-opacity": [
                "interpolate",
                ["linear"],
                ["zoom"],
                8, themeRef.current === "dark" ? 0.95 : 0.68,
                12, themeRef.current === "dark" ? 0.86 : 0.58,
                14, themeRef.current === "dark" ? 0.68 : 0.42,
              ],
            },
          },
          firstSymbolId,
        );

        ensureSource(SOURCE_ID, {
          type: "geojson",
          data: dataRef.current,
          cluster: true,
          // Stop clustering once streets are legible so individual reports
          // become addressable at neighbourhood zoom.
          clusterMaxZoom: 14,
          /*
           * 45 px rather than 55. Supercluster re-clusters at every integer
           * zoom, so the radius sets how much a bubble has to be pulled apart
           * before it splits: a wide radius holds big clusters together for
           * several zoom levels and then dumps them into many at once. A
           * tighter radius splits earlier and in smaller steps, which is what
           * makes zooming feel like a cluster dividing rather than popping.
           */
          clusterRadius: 45,
        });

        // Density wash — strongest zoomed out, faded once clusters and pins
        // carry the detail themselves.
        ensureLayer({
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
         * Cluster bubbles are deliberately **neutral** — one dark (or light)
         * bubble carrying a count, with no type colour.
         *
         * The alternative, tinting by dominant type, was tried and rejected:
         * it reads as "this area is potholes" when the dominant type may hold
         * a bare plurality, and it puts the type palette on the one mark that
         * is explicitly a summary. Keeping clusters neutral leaves colour
         * meaning exactly one thing — the type of a single report — and lets
         * the pins carry it without competition.
         */
        const clusterFill = themeRef.current === "dark" ? "#e7e5e4" : "#1c1917";
        const clusterText = themeRef.current === "dark" ? "#1c1917" : "#ffffff";

        ensureLayer({
          id: LAYERS.clusters,
          type: "circle",
          source: SOURCE_ID,
          filter: ["has", "point_count"],
          paint: {
            "circle-color": clusterFill,
            // Grows smoothly with the count rather than in steps, so a cluster
            // splitting into two does not jump size.
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["get", "point_count"],
              2, 15,
              10, 19,
              30, 24,
              75, 30,
              200, 36,
            ],
            "circle-opacity": 0.95,
            "circle-stroke-width": 3,
            "circle-stroke-color":
              themeRef.current === "dark"
                ? "rgba(28,25,23,0.55)"
                : "rgba(255,255,255,0.65)",
          },
        });

        if (!fallbackStyleRef.current) {
          ensureLayer({
            id: LAYERS.clusterCount,
            type: "symbol",
            source: SOURCE_ID,
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
              "text-size": ["interpolate", ["linear"], ["get", "point_count"], 2, 12, 75, 15],
              "text-allow-overlap": true,
            },
            paint: { "text-color": clusterText },
          });
        }

        /**
         * Individual reports: fill carries the issue type, the icon on top
         * repeats it.
         *
         * Status moved to the stroke when type took over the fill. It still
         * needs somewhere to live — a resolved report should not look like an
         * open one — but type is what someone scanning the map is reading for.
         */
        ensureLayer({
          id: LAYERS.point,
          type: "circle",
          source: SOURCE_ID,
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": issueColorExpression(),
            "circle-radius": selectedRadius(selectedIdRef.current),
            "circle-stroke-width": 2.5,
            "circle-stroke-color": [
              "match",
              ["get", "status"],
              "RESOLVED", "#10b981",
              "IN_PROGRESS", "#60a5fa",
              "#ffffff",
            ],
          },
        });

        ensureLayer({
          id: LAYERS.pointIcon,
          type: "symbol",
          source: SOURCE_ID,
          filter: ["!", ["has", "point_count"]],
          layout: {
            "icon-image": issueIconExpression(),
            /*
             * Sprites are 72 px, so these factors are small by construction:
             * the glyph is sized to sit *inside* the pin, at roughly the pin's
             * radius. Anything larger spills over the circle and the two stop
             * reading as one mark.
             */
            "icon-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              13, 0.1,
              15, 0.15,
              17.5, 0.2,
            ],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
          paint: {
            "icon-opacity": ["interpolate", ["linear"], ["zoom"], 12.5, 0, 13.6, 1],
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

      const publishViewport = () => {
        const bounds = map.getBounds();
        onViewportChangeRef.current([
          [bounds.getWest(), bounds.getSouth()],
          [bounds.getEast(), bounds.getNorth()],
        ]);
        const center = map.getCenter();
        onCameraChangeRef.current({
          center: [center.lng, center.lat],
          zoom: map.getZoom(),
          bearing: map.getBearing(),
          pitch: map.getPitch(),
        });
      };

      /**
       * `moveend` fires once per gesture, but a gesture is cheap to repeat:
       * a flick-pan-flick across the city fires it three times in under a
       * second, and each one refetches every report in the new viewport.
       * A short trailing delay collapses that burst into the one viewport
       * the user actually stopped on.
       *
       * Deliberately not applied to `load` — the first paint should fetch
       * immediately, not 250 ms late.
       */
      const publishViewportSoon = () => {
        clearTimeout(viewportTimer);
        viewportTimer = setTimeout(publishViewport, 250);
      };

      map.on("load", publishViewport);
      map.on("moveend", publishViewportSoon);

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
        routerRef.current.push(`/track/${encodeURIComponent(props.trackingId)}`);
      });

      // Clicking bare map clears the selection.
      map.on("click", (event) => {
        const hits = map.queryRenderedFeatures(event.point, {
          layers: [LAYERS.point, LAYERS.clusters],
        });
        if (hits.length === 0) {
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
      clearTimeout(viewportTimer);
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Created once; theme and data are pushed in by the effects below rather
    // than tearing down and rebuilding the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Basemap follows the app theme; `styledata` reinstalls our layers after.
  useEffect(() => {
    mapRef.current?.setStyle(mapStyle(theme, fallbackStyleRef.current));
  }, [theme]);

  useEffect(() => {
    const source = mapRef.current?.getSource(SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    source?.setData(data);
  }, [data]);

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

function readInitialFocus(): InitialFocus | null {
  const params = new URLSearchParams(window.location.search);
  const latParam = params.get("lat");
  const lngParam = params.get("lng");
  // `.get()` returns null when the param is absent, and `Number(null)` is 0
  // — not NaN — so this must be checked before the finite check, or a plain
  // `/map` visit (no lat/lng at all) is misread as a request to focus (0, 0).
  if (latParam === null || lngParam === null) return null;

  const lat = Number(latParam);
  const lng = Number(lngParam);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  const zoomParam = params.get("z");
  const rawZoom = zoomParam === null ? NaN : Number(zoomParam);
  const zoom = Number.isFinite(rawZoom)
    ? Math.min(18, Math.max(10, rawZoom))
    : 16;

  return { center: [lng, lat], zoom };
}

/**
 * `match` on issueType → fill colour, built from the shared palette so the map
 * and the legend can never drift apart.
 */
function mapStyle(
  theme: "light" | "dark",
  fallback: boolean,
): string | StyleSpecification {
  if (!fallback) return BASEMAPS[theme];

  return {
    version: 8,
    sources: {},
    layers: [
      {
        id: "offline-background",
        type: "background",
        paint: {
          "background-color": theme === "dark" ? "#100e0c" : "#faf8f5",
        },
      },
    ],
  };
}

function issueColorExpression() {
  const cases = ALL_ISSUE_TYPES.flatMap((type) => [type, ISSUE_STYLES[type].color]);
  return [
    "match",
    ["get", "issueType"],
    ...cases,
    ISSUE_STYLES.OTHER.color,
  ] as unknown as string;
}

function issueIconExpression() {
  const cases = ALL_ISSUE_TYPES.flatMap((type) => [type, ISSUE_STYLES[type].icon]);
  return [
    "match",
    ["get", "issueType"],
    ...cases,
    ISSUE_STYLES.OTHER.icon,
  ] as unknown as string;
}

/**
 * Rasterises each type icon into a MapLibre sprite.
 *
 * MapLibre symbol layers take images, not markup, so the shared SVG path data
 * is drawn to a canvas once and handed over as an ImageBitmap. Done at 3× the
 * drawn size because the sprite is fixed at upload and would otherwise soften
 * on a retina screen or when `icon-size` grows with zoom.
 *
 * White glyphs: every pin fill in the palette is saturated enough to carry
 * white, and one colour avoids a second sprite per type.
 */
async function loadIssueIcons(): Promise<[string, ImageData][]> {
  const SIZE = 72;

  /*
   * Via <img> and a canvas, not `createImageBitmap(blob)`.
   *
   * Chromium rejects SVG blobs passed to createImageBitmap — it needs an
   * intrinsic size it will not infer from markup — and the rejection landed in
   * the middle of map setup, so `install()` never ran and the map came up with
   * no layers at all. Decoding through an <img> gives the SVG a size from its
   * width/height attributes, and ImageData is the least ambiguous thing to
   * hand MapLibre.
   */
  const decode = (svg: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image(SIZE, SIZE);
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("icon decode failed"));
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    });

  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];

  const out: [string, ImageData][] = [];
  for (const type of ALL_ISSUE_TYPES) {
    const { icon } = ISSUE_STYLES[type];
    const img = await decode(issueIconSvg(icon, "#ffffff", SIZE));
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.drawImage(img, 0, 0, SIZE, SIZE);
    out.push([icon, ctx.getImageData(0, 0, SIZE, SIZE)]);
  }
  return out;
}

/**
 * Pin radius: grows with zoom, and grows again for the selected report.
 *
 * Zoom-dependent because the pin now has to hold an icon. A fixed 7 px dot
 * leaves room for a glyph of about five pixels, which is a smudge — the pin
 * has to open up as it becomes the thing being looked at.
 */
function selectedRadius(selectedId: string | null) {
  /*
   * The zoom interpolation has to be the OUTER expression, with the
   * selected/unselected choice inside each stop — not the other way round.
   * MapLibre only allows `["zoom"]` at the top level of a property
   * expression; nesting it inside a `case` fails validation and the layer is
   * silently never added, taking every report pin off the map with it.
   */
  const pick = (selected: number, normal: number) => [
    "case",
    ["==", ["get", "trackingId"], selectedId ?? "__none__"],
    selected,
    normal,
  ];

  return [
    "interpolate",
    ["linear"],
    ["zoom"],
    12, pick(9, 6),
    15, pick(13, 9.5),
    17.5, pick(16, 12.5),
  ] as unknown as number;
}
