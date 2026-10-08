"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useRef } from "react";

import { BANGALORE, BASEMAPS } from "@/lib/map";
import { useReducedMotion } from "@/lib/useReducedMotion";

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
 * <p>A fixed pin at the centre with the map dragged underneath, rather than a
 * marker you drag. On a phone your thumb covers a dragged marker at exactly the
 * moment you are trying to place it precisely, and the target is a 40 px
 * marker; here the target is the whole viewport and the pin is never occluded.
 *
 * <p>The selected coordinate is read from {@link MapLibreMap#getCenter} only
 * when the map comes to rest ({@code moveend}) — never per frame. Panning is
 * then just native map movement with no React work in the loop, and the "pick
 * up, drop, read" model matches how the reporter thinks about it. A
 * {@code movestart}/{@code moveend} pair lets the caller show a "moving…" hint
 * without a per-frame cost (two renders per gesture, not sixty).
 */
export function PickerMap({
  latitude,
  longitude,
  onPick,
  onMovingChange,
  theme,
  className,
}: {
  latitude: number | null;
  longitude: number | null;
  /** The map has come to rest — this is the point the report will carry. */
  onPick: (lat: number, lng: number) => void;
  /** Fires true when a drag/zoom starts, false when it settles. Not per frame. */
  onMovingChange?: (moving: boolean) => void;
  theme: "light" | "dark";
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  const onPickRef = useRef(onPick);
  const onMovingChangeRef = useRef(onMovingChange);
  const reduceMotion = useReducedMotion();
  const reduceMotionRef = useRef(reduceMotion);
  /**
   * The last coordinate this component reported upward.
   *
   * Without it the `value → map` effect below would re-centre the map onto the
   * position it just reported after every drag, which reads as the map fighting
   * back.
   */
  const emittedRef = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    onPickRef.current = onPick;
    onMovingChangeRef.current = onMovingChange;
    reduceMotionRef.current = reduceMotion;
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

      // movestart/moveend only — the coordinate is read when the pin is at
      // rest, not while it is being dragged. The `originalEvent` guard keeps
      // programmatic `easeTo` recentres (a GPS fix landing) from flashing the
      // "moving…" hint.
      map.on("movestart", (event) => {
        if ("originalEvent" in event && event.originalEvent) {
          onMovingChangeRef.current?.(true);
        }
      });

      // Only `moveend`, and only after the reporter has actually moved the map:
      // the opening centre (a Bengaluru fallback, say) is never treated as a
      // chosen location — see the "does not silently supply a default" rule.
      map.on("moveend", () => {
        const centre = map.getCenter();
        emittedRef.current = { lat: centre.lat, lng: centre.lng };
        onMovingChangeRef.current?.(false);
        onPickRef.current(centre.lat, centre.lng);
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
      duration: reduceMotionRef.current ? 0 : 600,
    });
  }, [latitude, longitude]);

  return (
    <div className={className}>
      <div
        ref={containerRef}
        data-testid="picker-map"
        className="size-full"
        aria-label="Map for choosing the report location. Drag the map to move the pin."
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
