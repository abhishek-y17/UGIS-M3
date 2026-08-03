"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef } from "react";

import { BANGALORE, BASEMAPS } from "@/lib/map";

/** Street level — close enough to tell which side of the road the pin is on. */
const PICK_ZOOM = 16.5;

/**
 * Below this the two coordinates are the same place, and re-centring would
 * fight the user's own panning. ~1 m, well under GPS accuracy.
 */
const SAME_PLACE_DEGREES = 0.00001;

/**
 * The map behind the report form's location picker.
 *
 * <p>A fixed pin at the centre with the map moving underneath, rather than a
 * marker you drag. On a phone your thumb covers a dragged marker at exactly the
 * moment you are trying to place it precisely, and the target is a 40 px
 * marker; here the target is the whole viewport and the pin is never occluded.
 * It also gives a single unambiguous answer at all times — wherever the
 * crosshair is — which is what makes "coordinates update live" honest.
 *
 * Kept separate from `MapView`: that one owns clustering, boundaries, popups
 * and a theme-swapping layer stack. This has no data layers at all, and
 * bolting a second mode onto that component would tangle both.
 */
export function PickerMap({
  latitude,
  longitude,
  onMove,
  onSettle,
  theme,
  className,
}: {
  latitude: number | null;
  longitude: number | null;
  /** Fires continuously while the map moves — this is the live coordinate. */
  onMove: (lat: number, lng: number) => void;
  /**
   * Fires once the map comes to rest.
   *
   * Separate from `onMove` so callers can keep an expensive consumer — a
   * parent form re-render, a network call — off the per-frame path without
   * giving up a live readout.
   */
  onSettle: (lat: number, lng: number) => void;
  theme: "light" | "dark";
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  const onMoveRef = useRef(onMove);
  const onSettleRef = useRef(onSettle);
  /**
   * The last coordinate this component reported upward.
   *
   * Without it the `value → map` effect below would fire on every frame of the
   * user's own panning and re-centre the map onto the position it just
   * reported, which reads as the map fighting back.
   */
  const emittedRef = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    onMoveRef.current = onMove;
    onSettleRef.current = onSettle;
  });

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const maplibre = await import("maplibre-gl");
      if (cancelled || !containerRef.current) return;

      // Same self-hosted worker as MapView — Turbopack cannot resolve the
      // sibling chunk the bundled worker imports, and the map silently renders
      // nothing when the worker fails to start.
      maplibre.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

      const map = new maplibre.Map({
        container: containerRef.current,
        style: BASEMAPS[theme],
        center:
          latitude != null && longitude != null
            ? [longitude, latitude]
            : BANGALORE.center,
        zoom: latitude != null && longitude != null ? PICK_ZOOM : 12,
        attributionControl: { compact: true },
      });
      mapRef.current = map;

      if (process.env.NODE_ENV !== "production") {
        (window as unknown as { __ugisPickerMap?: MapLibreMap }).__ugisPickerMap =
          map;
      }

      map.addControl(
        new maplibre.NavigationControl({ showCompass: false }),
        "bottom-right",
      );

      // `move` rather than `moveend`: the coordinate readout is meant to track
      // the pin continuously. The expensive lookups downstream are debounced
      // separately, so this staying cheap is what keeps that split working.
      map.on("move", () => {
        const centre = map.getCenter();
        emittedRef.current = { lat: centre.lat, lng: centre.lng };
        onMoveRef.current(centre.lat, centre.lng);
      });

      map.on("moveend", () => {
        const centre = map.getCenter();
        onSettleRef.current(centre.lat, centre.lng);
      });

      // Tapping somewhere brings it under the pin. With a centre-pin the
      // gesture is really panning, but "tap the map to place your report" is
      // what the empty state promises, and on a phone a tap is a much smaller
      // ask than dragging a city across the screen.
      map.on("click", (event) => {
        map.easeTo({ center: event.lngLat, duration: 400 });
      });
    })();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Created once. Centre and theme are pushed in by the effects below rather
    // than by rebuilding the map, which would drop the user's zoom.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Theme swap: no custom sources or layers here, so a plain restyle is safe. */
  useEffect(() => {
    mapRef.current?.setStyle(BASEMAPS[theme]);
  }, [theme]);

  /**
   * Recentre when the coordinate is changed from outside — a GPS fix arriving,
   * or the reporter retrying location. Movement the map itself originated is
   * filtered out by the emitted-coordinate check.
   */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || latitude == null || longitude == null) return;

    const emitted = emittedRef.current;
    if (
      emitted &&
      Math.abs(emitted.lat - latitude) < SAME_PLACE_DEGREES &&
      Math.abs(emitted.lng - longitude) < SAME_PLACE_DEGREES
    ) {
      return;
    }

    map.easeTo({
      center: [longitude, latitude],
      zoom: Math.max(map.getZoom(), PICK_ZOOM),
      duration: 600,
    });
  }, [latitude, longitude]);

  return (
    <div className={className}>
      <div
        ref={containerRef}
        data-testid="picker-map"
        className="size-full"
        aria-label="Map for choosing the report location. Pan to move the pin."
        role="application"
      />

      {/*
        The pin is a DOM overlay pinned to the centre rather than a MapLibre
        marker, so it cannot drift by a frame during an animated pan — it is
        the crosshair, and it has to be exactly where the reading comes from.
        `-translate-y-full` puts the point of the teardrop on the centre, not
        its middle.
      */}
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
        aria-hidden
      >
        <div className="-translate-y-full">
          <svg
            viewBox="0 0 24 24"
            className="size-9 drop-shadow-md"
            fill="none"
            stroke="currentColor"
          >
            <path
              d="M12 22s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"
              className="fill-primary stroke-primary-contrast"
              strokeWidth="1.5"
            />
            <circle cx="12" cy="11" r="2.4" className="fill-primary-contrast" />
          </svg>
        </div>
        {/* Ground shadow, so the pin reads as standing on the centre point. */}
        <span className="absolute size-1.5 rounded-full bg-foreground/30" />
      </div>
    </div>
  );
}
