"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { formatWard } from "@/lib/geo";
import { formatCoords } from "@/lib/format";
import { useLocationDetails } from "@/lib/useLocationDetails";
import { useResolvedTheme } from "@/lib/theme";
import {
  AlertIcon,
  BuildingIcon,
  CheckIcon,
  CrosshairIcon,
  MapIcon,
  PinIcon,
  RoadSignIcon,
} from "./icons";
import { PickerMap } from "./PickerMap";
import { Button, Spinner, cx } from "./ui-styles";

export type Coords = { latitude: number; longitude: number; accuracy?: number };

/** Rough bounds of the supported region — mirrors the DB check constraint. */
const BOUNDS = { minLat: 11, maxLat: 15, minLng: 74, maxLng: 79 };

const GEO_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 10_000,
  maximumAge: 30_000,
};

/**
 * Shown when the browser refuses location. On iOS this is usually Location
 * Services being off for the browser system-wide, which fails the request
 * without ever prompting — so name the setting rather than say "denied".
 */
const LOCATION_BLOCKED_MESSAGE =
  "Location is blocked for this browser. On iPhone: open Settings → Privacy & " +
  "Security → Location Services, turn it on, and set Safari Websites to “Ask” " +
  "or “While Using”. On other devices, allow location for this site. Or " +
  "just drag the map below to your spot.";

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
 * or from the reporter dragging the map, everything downstream — the coordinate
 * readout, the ward lookup, the road name, what gets submitted — reads from
 * that one value.
 *
 * <p>The map is the fixed-centre-pin kind: the reporter drags the map under a
 * pin that never moves, and the pin's coordinate is read only when the map
 * comes to rest (see {@link PickerMap}). Nothing re-renders per frame of a
 * drag.
 *
 * <p>A pin is not the report's location until the reporter presses
 * "Confirm location". Until then the form holds `null` and cannot be submitted,
 * exactly like the photo-required rule. After confirming, "Adjust location"
 * re-opens the map.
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
  const [confirmed, setConfirmed] = useState(Boolean(value));
  const [moving, setMoving] = useState(false);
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
   * non-null, so "not confirmed" and "cannot submit" are the same fact.
   */
  const commit = useCallback((next: Coords | null) => {
    onChangeRef.current(next != null && withinRegion(next) ? next : null);
  }, []);

  const handleSuccess = useCallback((position: GeolocationPosition) => {
    const coords: Coords = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: position.coords.accuracy,
    };
    setLocating(false);
    setSource("gps");
    setPin(coords);
    // A GPS fix is a proposal, not a confirmation — the reporter still presses
    // Confirm (or drags the map first). Keep the form gated until they do.
    setConfirmed(false);
    onChangeRef.current(null);
  }, []);

  /** Every failure path lands the same way: stop the spinner, explain, open the map. */
  const failToMap = useCallback((reason: string) => {
    setLocating(false);
    setFailure(reason);
    setMapOpen(true);
  }, []);

  const handleError = useCallback(
    (err: GeolocationPositionError) => {
      if (err.code === err.PERMISSION_DENIED) {
        failToMap(insecureOriginMessage() ?? LOCATION_BLOCKED_MESSAGE);
      } else if (err.code === err.TIMEOUT) {
        failToMap("Finding your location took too long — drag the map to your spot.");
      } else {
        failToMap("Your device couldn't determine where you are — drag the map to your spot.");
      }
    },
    [failToMap],
  );

  const locate = useCallback(() => {
    const geo =
      typeof navigator !== "undefined" ? navigator.geolocation : undefined;

    if (!geo) {
      failToMap("This browser can't share your location — drag the map to your spot.");
      return;
    }

    setFailure(null);
    setLocating(true);

    const request = () =>
      geo.getCurrentPosition(handleSuccess, handleError, GEO_OPTIONS);

    // iOS with Location Services off for the browser rejects the request
    // without ever prompting; a "denied" permission state means the same on
    // any device. Check first so we skip straight to the map + guidance
    // instead of showing a spinner that leads nowhere.
    const perms =
      typeof navigator !== "undefined" ? navigator.permissions : undefined;
    if (perms?.query) {
      perms
        .query({ name: "geolocation" as PermissionName })
        .then((status) =>
          status.state === "denied"
            ? failToMap(LOCATION_BLOCKED_MESSAGE)
            : request(),
        )
        .catch(request);
    } else {
      request();
    }
  }, [handleSuccess, handleError, failToMap]);

  // Requested on mount because the reporter is standing at the issue. The
  // effect body only calls the browser API; state changes arrive later through
  // the callbacks, never synchronously during render.
  useEffect(() => {
    if (started.current || value) return;
    started.current = true;
    locate();
  }, [locate, value]);

  /** A drag has started — the readout waits until the map is at rest again. */
  const handleMovingChange = useCallback((next: boolean) => {
    setMoving(next);
  }, []);

  /**
   * The map has come to rest (or seeded its initial centre). This is the only
   * point the pin coordinate updates — never mid-drag.
   */
  const handleMapPick = useCallback(
    (latitude: number, longitude: number) => {
      setSource("manual");
      setPin({ latitude, longitude });
      // Moving the map un-confirms: the form goes back to "no location" until
      // the reporter presses Confirm again.
      setConfirmed(false);
      onChangeRef.current(null);
    },
    [],
  );

  const handleConfirm = useCallback(() => {
    if (!pin || !withinRegion(pin)) return;
    setConfirmed(true);
    setMapOpen(false);
    commit(pin);
  }, [pin, commit]);

  const handleAdjust = useCallback(() => {
    setConfirmed(false);
    setMapOpen(true);
    onChangeRef.current(null);
  }, []);

  const showConfirmBar = !confirmed && inRegion && !locating;

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface-muted/60">
      <div className="p-4">
        {locating && (
          <div className="flex items-center gap-3 text-sm text-muted">
            <Spinner className="text-primary" />
            Finding your location…
          </div>
        )}

        {!locating && failure && !confirmed && (
          <div
            className="flex items-start gap-3"
            data-testid="location-failure"
          >
            <span className="mt-0.5 shrink-0 text-primary">
              <AlertIcon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                We couldn&apos;t get your location automatically — drag the map to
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
            Drag the map to bring your spot under the pin.
          </p>
        )}

        {/* Confirmed: a compact, locked-in summary. */}
        {confirmed && pin && (
          <div className="animate-fade flex items-start gap-3" data-testid="location-confirmed">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-resolved text-white">
              <CheckIcon className="size-4" />
            </span>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm font-medium">Location set</p>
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
                    : "Outside the Bengaluru ward area"
                }
              >
                {details.ward ? formatWard(details.ward) : undefined}
              </DetailLine>
              <p className="font-mono text-xs text-muted" data-testid="location-coords">
                {formatCoords(pin.latitude, pin.longitude)}
              </p>
            </div>
          </div>
        )}

        {/* Unconfirmed pin: what's under the crosshair right now. */}
        {!confirmed && pin && (
          <div className="animate-fade flex items-start gap-3">
            <span
              className={cx(
                "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
                "bg-primary text-primary-contrast",
                source === "gps" && !moving && "animate-pulse-ring",
              )}
            >
              <PinIcon className="size-4" />
            </span>

            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm font-medium">
                {moving
                  ? "Finding the spot…"
                  : source === "gps"
                    ? "Location found — confirm or adjust it"
                    : "Pin placed — confirm it below"}
              </p>

              {moving ? (
                <p className="text-xs text-muted">
                  Let go when the pin is over your spot.
                </p>
              ) : (
                <>
                  {/*
                    Road name and ward are shown together and labelled
                    distinctly. They answer different questions — "is this my
                    street?" and "who will this reach?" — and come from
                    different places, one of which is allowed to be missing.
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
                        : "Outside the Bengaluru ward area"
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
                </>
              )}

              {!inRegion && !moving && (
                <p role="alert" className="text-xs text-primary">
                  That&apos;s outside the area UGIS-M3 covers. Drag the pin back
                  into the Bengaluru region.
                </p>
              )}
            </div>
          </div>
        )}

        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {/* "Use my location" sits first — it's the button most people reach
              for, so it should never be below the map toggle. */}
          {!locating && !confirmed && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={locate}
              data-testid="use-my-location"
            >
              <CrosshairIcon className="size-4" />
              Use my location
            </Button>
          )}

          {confirmed ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleAdjust}
              data-testid="adjust-location"
            >
              <MapIcon className="size-4" />
              Adjust location
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setMapOpen((open) => !open)}
              aria-expanded={mapOpen}
              data-testid="toggle-map-picker"
            >
              <MapIcon className="size-4" />
              {mapOpen ? "Hide map" : pin ? "Adjust on map" : "Choose location on the map"}
            </Button>
          )}
        </div>
      </div>

      {mapOpen && !confirmed && (
        <div className="relative h-64 w-full border-t border-border sm:h-72">
          <PickerMap
            latitude={pin?.latitude ?? null}
            longitude={pin?.longitude ?? null}
            onPick={handleMapPick}
            onMovingChange={handleMovingChange}
            theme={theme}
            className="absolute inset-0"
          />
        </div>
      )}

      {showConfirmBar && (
        <div className="border-t border-border bg-surface p-3">
          <Button
            type="button"
            size="lg"
            onClick={handleConfirm}
            disabled={moving}
            className="w-full"
            data-testid="confirm-location"
          >
            <CheckIcon className="size-5" />
            Confirm location
          </Button>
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
