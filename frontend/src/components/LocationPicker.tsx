"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { formatWard } from "@/lib/geo";
import { formatCoords } from "@/lib/format";
import { useLocationDetails } from "@/lib/useLocationDetails";
import { useResolvedTheme } from "@/lib/theme";
import {
  AlertIcon,
  BuildingIcon,
  CrosshairIcon,
  MapIcon,
  PinIcon,
  RoadSignIcon,
} from "./icons";
import { PickerMap } from "./PickerMap";
import { Button, Spinner, cx } from "./ui";

export type Coords = { latitude: number; longitude: number; accuracy?: number };

/** Rough bounds of the supported region — mirrors the DB check constraint. */
const BOUNDS = { minLat: 11, maxLat: 15, minLng: 74, maxLng: 79 };

const GEO_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 15_000,
  maximumAge: 30_000,
};

/**
 * Browsers refuse geolocation outside a secure context and report it as
 * PERMISSION_DENIED — the same code as a user saying no.
 *
 * Telling someone to "enable it in your browser settings" in that case sends
 * them somewhere that cannot help: nothing is denied and no setting exists.
 * `localhost` is treated as secure, so this only ever fires when the app is
 * reached over plain HTTP by IP or hostname — typically from a phone on the
 * same Wi-Fi, which is exactly when the report flow matters most.
 *
 * Returns null when the origin is fine, so the caller keeps its normal message.
 */
function insecureOriginMessage(): string | null {
  if (typeof window === "undefined" || window.isSecureContext) return null;
  return (
    `Your browser only shares location over a secure connection, and this page ` +
    `is on ${window.location.protocol}//${window.location.host}.`
  );
}

function withinRegion({ latitude, longitude }: Coords) {
  return (
    latitude >= BOUNDS.minLat &&
    latitude <= BOUNDS.maxLat &&
    longitude >= BOUNDS.minLng &&
    longitude <= BOUNDS.maxLng
  );
}

/** Where the current pin came from. Changes what we can honestly say about it. */
type Source = "gps" | "manual";

/**
 * The report's location (roadmap 1.4.4).
 *
 * One picker with a single source of truth: `pin`. Whether it arrived from GPS
 * or from the reporter moving the map, everything downstream — the coordinate
 * readout, the ward lookup, the road name, what gets submitted — reads from
 * that one value.
 *
 * Nothing here is a dead end. Every way automatic location can fail lands in
 * the same place, with the map open and an invitation to place the pin by hand,
 * because a reporter standing next to a broken drain should never be stopped by
 * a permissions dialog.
 */
export function LocationPicker({
  value,
  onChange,
}: {
  value: Coords | null;
  onChange: (coords: Coords | null) => void;
}) {
  const [pin, setPin] = useState<Coords | null>(value);
  const [source, setSource] = useState<Source | null>(value ? "manual" : null);
  const [locating, setLocating] = useState(!value);
  const [failure, setFailure] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);

  const started = useRef(false);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  const theme = useResolvedTheme() ?? "light";
  const inRegion = pin != null && withinRegion(pin);

  // Lookups only make sense for a point we would actually accept.
  const details = useLocationDetails(
    inRegion ? pin.latitude : null,
    inRegion ? pin.longitude : null,
  );

  /**
   * Hands a settled coordinate to the form.
   *
   * A pin outside the supported region commits as null — the map is not
   * fenced, but a report from Chennai is not something this app can route, and
   * the backend would reject it anyway. Submission is gated on this being
   * non-null, so "no usable coordinate" and "cannot submit" are the same fact.
   *
   * Called at the points a location actually settles rather than from an effect
   * on the pin: the pin updates on every frame of a pan, and pushing that into
   * the parent would re-render the whole form sixty times a second on exactly
   * the mid-range phone this is built for.
   */
  const commit = useCallback((next: Coords | null) => {
    onChangeRef.current(next != null && withinRegion(next) ? next : null);
  }, []);

  const handleSuccess = useCallback(
    (position: GeolocationPosition) => {
      const coords: Coords = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
      };
      setLocating(false);
      setSource("gps");
      setPin(coords);
      commit(coords);
    },
    [commit],
  );

  const handleError = useCallback((err: GeolocationPositionError) => {
    const reason =
      err.code === err.PERMISSION_DENIED
        ? (insecureOriginMessage() ??
          "Location permission is turned off for this site.")
        : err.code === err.TIMEOUT
          ? "Finding your location took too long."
          : "Your device couldn't determine where you are.";

    setLocating(false);
    setFailure(reason);
    // The fallback is the point of this branch: open the map rather than
    // leaving a retry button as the only way forward.
    setMapOpen(true);
  }, []);

  const locate = useCallback(() => {
    const geo =
      typeof navigator !== "undefined" ? navigator.geolocation : undefined;

    if (!geo) {
      setLocating(false);
      setFailure("This browser can't share your location.");
      setMapOpen(true);
      return;
    }

    setFailure(null);
    setLocating(true);
    geo.getCurrentPosition(handleSuccess, handleError, GEO_OPTIONS);
  }, [handleSuccess, handleError]);

  // Requested on mount because the reporter is standing at the issue. The
  // effect body only calls the browser API; state changes arrive later through
  // the callbacks, never synchronously during render.
  useEffect(() => {
    if (started.current || value) return;
    started.current = true;
    locate();
  }, [locate, value]);

  /** Every frame of a pan: drives the readout and the debounced lookups. */
  const handleMapMove = useCallback((latitude: number, longitude: number) => {
    setSource("manual");
    setPin({ latitude, longitude });
  }, []);

  /** The map has come to rest — this is what the report will carry. */
  const handleMapSettle = useCallback(
    (latitude: number, longitude: number) => {
      commit({ latitude, longitude });
    },
    [commit],
  );

  // Driven only by `mapOpen`. Deriving it from the failure state as well meant
  // the toggle could not win against it, so "Hide map" did nothing on exactly
  // the path where the map opens by itself. Failure opens it; the reporter
  // still gets to close it.
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface-muted/60">
      <div className="p-4">
        {locating && (
          <div className="flex items-center gap-3 text-sm text-muted">
            <Spinner className="text-primary" />
            Finding your location…
          </div>
        )}

        {!locating && failure && (
          <div
            className="flex items-start gap-3"
            data-testid="location-failure"
          >
            <span className="mt-0.5 shrink-0 text-primary">
              <AlertIcon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                We couldn&apos;t get your location automatically — tap the map to
                place your report
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {failure}
              </p>
            </div>
          </div>
        )}

        {!locating && !failure && !pin && (
          <p className="text-sm text-muted">
            Move the map or tap it to place the pin where the issue is.
          </p>
        )}

        {pin && (
          <div className="animate-fade flex items-start gap-3">
            <span
              className={cx(
                "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
                "bg-primary text-primary-contrast",
                source === "gps" && "animate-pulse-ring",
              )}
            >
              <PinIcon className="size-4" />
            </span>

            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm font-medium">
                {source === "gps" ? "Location captured" : "Location set on map"}
              </p>

              {/*
                Road name and ward are shown together and labelled distinctly.
                They answer different questions — "is this my street?" and
                "who will this reach?" — and they come from different places,
                one of which is allowed to be missing.
              */}
              <DetailLine
                icon={<RoadSignIcon className="size-4" />}
                loading={details.placeStatus === "loading"}
                title={details.place?.displayName ?? undefined}
                testId="location-place"
                placeholder="Street name unavailable"
              >
                {details.place?.label}
              </DetailLine>

              <DetailLine
                icon={<BuildingIcon className="size-4" />}
                loading={details.wardStatus === "loading"}
                testId="location-ward"
                placeholder={
                  details.wardStatus === "error"
                    ? "Couldn't check the ward"
                    : "Outside the GBA ward area"
                }
              >
                {details.ward ? formatWard(details.ward) : undefined}
              </DetailLine>

              <p
                className="font-mono text-xs text-muted"
                data-testid="location-coords"
              >
                {formatCoords(pin.latitude, pin.longitude)}
                {source === "gps" && pin.accuracy != null && (
                  <span className="ml-2 font-sans">
                    ±{Math.round(pin.accuracy)} m
                  </span>
                )}
              </p>

              {!inRegion && (
                <p role="alert" className="text-xs text-primary">
                  That&apos;s outside the area UGIS covers. Move the pin back
                  into the Bengaluru region.
                </p>
              )}
            </div>
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setMapOpen((open) => !open)}
            aria-expanded={mapOpen}
            data-testid="toggle-map-picker"
          >
            <MapIcon className="size-4" />
            {mapOpen
              ? "Hide map"
              : pin
                ? "Adjust on map"
                : "Choose location on the map"}
          </Button>

          {!locating && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={locate}
              data-testid="use-my-location"
            >
              <CrosshairIcon className="size-4" />
              Use my location
            </Button>
          )}
        </div>
      </div>

      {mapOpen && (
        <div className="relative h-64 w-full border-t border-border sm:h-72">
          <PickerMap
            latitude={pin?.latitude ?? null}
            longitude={pin?.longitude ?? null}
            onMove={handleMapMove}
            onSettle={handleMapSettle}
            theme={theme}
            className="absolute inset-0"
          />
        </div>
      )}
    </div>
  );
}

/**
 * One line of location context.
 *
 * The placeholder is deliberately as prominent as a real value: "street name
 * unavailable" is information, and quietly collapsing the row would leave the
 * reporter wondering whether it is still loading.
 */
function DetailLine({
  icon,
  children,
  loading,
  placeholder,
  title,
  testId,
}: {
  icon: ReactNode;
  children?: string;
  loading: boolean;
  placeholder: string;
  title?: string;
  testId: string;
}) {
  return (
    <p
      className="flex items-start gap-1.5 text-xs leading-relaxed"
      data-testid={testId}
      title={title}
    >
      <span className="mt-px shrink-0 text-muted">{icon}</span>
      {loading && !children ? (
        <span className="text-muted/70">Looking up…</span>
      ) : children ? (
        <span className="min-w-0">{children}</span>
      ) : (
        <span className="text-muted/70">{placeholder}</span>
      )}
    </p>
  );
}
