"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { formatCoords } from "@/lib/format";
import { AlertIcon, PinIcon } from "./icons";
import { Button, Spinner } from "./ui";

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
    `is on ${window.location.protocol}//${window.location.host}. Open it over ` +
    `HTTPS, or use localhost on the computer running the server.`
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

type State =
  | { kind: "locating" }
  | { kind: "ready"; coords: Coords }
  | { kind: "error"; message: string };

/**
 * Browser geolocation (roadmap 1.4.4).
 *
 * Location is requested on mount because the reporter is standing at the
 * issue. Every failure path is recoverable — a denied permission never
 * permanently blocks the report.
 *
 * State transitions happen only in geolocation callbacks or user events, never
 * synchronously inside the effect, which would cause a cascading re-render.
 */
export function LocationPicker({
  value,
  onChange,
}: {
  value: Coords | null;
  onChange: (coords: Coords | null) => void;
}) {
  const [state, setState] = useState<State>(
    value ? { kind: "ready", coords: value } : { kind: "locating" },
  );
  const started = useRef(false);

  const handleSuccess = useCallback(
    (position: GeolocationPosition) => {
      const coords: Coords = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
      };
      if (!withinRegion(coords)) {
        setState({
          kind: "error",
          message:
            "You appear to be outside Bangalore. UGIS only covers the GBA area right now.",
        });
        onChange(null);
        return;
      }
      setState({ kind: "ready", coords });
      onChange(coords);
    },
    [onChange],
  );

  const handleError = useCallback(
    (err: GeolocationPositionError) => {
      const message =
        err.code === err.PERMISSION_DENIED
          ? insecureOriginMessage() ??
            "Location permission was denied. Enable it in your browser settings to continue."
          : err.code === err.TIMEOUT
            ? "Finding your location took too long. Try again."
            : "Your location couldn't be determined.";
      setState({ kind: "error", message });
      onChange(null);
    },
    [onChange],
  );

  // Runs once on mount. The effect body only calls the browser API — the
  // resulting state change arrives asynchronously via the callbacks above.
  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const geo =
      typeof navigator !== "undefined" ? navigator.geolocation : undefined;

    if (!geo) {
      const id = setTimeout(
        () =>
          setState({
            kind: "error",
            message: "This browser can't share your location.",
          }),
        0,
      );
      return () => clearTimeout(id);
    }

    geo.getCurrentPosition(handleSuccess, handleError, GEO_OPTIONS);
  }, [handleSuccess, handleError]);

  /** Retry runs from a click, where setting state directly is correct. */
  function retry() {
    const geo =
      typeof navigator !== "undefined" ? navigator.geolocation : undefined;
    if (!geo) {
      setState({
        kind: "error",
        message: "This browser can't share your location.",
      });
      return;
    }
    setState({ kind: "locating" });
    geo.getCurrentPosition(handleSuccess, handleError, GEO_OPTIONS);
  }

  return (
    <div className="rounded-2xl border border-border bg-surface-muted/60 p-4">
      {state.kind === "locating" && (
        <div className="flex items-center gap-3 text-sm text-muted">
          <Spinner className="text-primary" />
          Finding your location…
        </div>
      )}

      {state.kind === "ready" && (
        <div className="animate-fade flex items-start gap-3">
          <span className="animate-pulse-ring mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-contrast">
            <PinIcon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Location captured</p>
            <p className="font-mono text-xs text-muted">
              {formatCoords(state.coords.latitude, state.coords.longitude)}
            </p>
            {state.coords.accuracy != null && (
              <p className="mt-0.5 text-xs text-muted/80">
                Accurate to about {Math.round(state.coords.accuracy)} m
              </p>
            )}
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={retry}>
            Redo
          </Button>
        </div>
      )}

      {state.kind === "error" && (
        <div className="flex items-start gap-3">
          <span className="mt-0.5 shrink-0 text-primary">
            <AlertIcon className="size-5" />
          </span>
          <div className="flex-1">
            <p className="text-sm">{state.message}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-2.5"
              onClick={retry}
            >
              Try again
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
