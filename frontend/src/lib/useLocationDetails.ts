"use client";

import { useEffect, useState } from "react";

import {
  lookupWard,
  peekPlace,
  peekWard,
  reverseGeocode,
  type Place,
  type Ward,
} from "./geo";

/**
 * How long the pin must sit still before each lookup fires.
 *
 * The two differ because the calls differ in kind. The ward is a local index
 * hit against our own table, so it can follow the pin closely enough to read as
 * live. The geocoder is a shared, rate-limited third party — firing it on every
 * pause would burn the one-request-per-second budget on coordinates the
 * reporter is only passing over, so it waits for the pin to actually settle.
 */
const WARD_DEBOUNCE_MS = 180;
const PLACE_DEBOUNCE_MS = 700;

export type LookupStatus = "idle" | "loading" | "done" | "error";

export type LocationDetails = {
  place: Place | null;
  placeStatus: LookupStatus;
  ward: Ward | null;
  wardStatus: LookupStatus;
};

/**
 * What a finished lookup produced, and the coordinate it was for.
 *
 * Carrying the coordinate is what makes the result self-describing: whether it
 * is current for the pin is then a comparison at render time rather than
 * something an effect has to keep in sync by clearing state.
 */
type Resolved<T> = {
  lat: number;
  lng: number;
  value: T | null;
  failed: boolean;
};

/**
 * Road name and ward for a moving pin.
 *
 * Both lookups are debounced, cached and cancellable, and neither can fail in a
 * way that affects the other — a dead geocoder still leaves a ward on screen,
 * and vice versa.
 *
 * Status is derived during render rather than stored. Storing it would mean an
 * effect clearing state the moment the pin moves, which is a synchronous
 * setState in an effect body and the cascading re-render that comes with it.
 * Deriving also gives stale-while-revalidating for free: the previous answer
 * stays on screen while the next one is fetched, so nudging the pin does not
 * blank the panel.
 */
export function useLocationDetails(
  lat: number | null,
  lng: number | null,
): LocationDetails {
  const [wardResult, setWardResult] = useState<Resolved<Ward> | null>(null);
  const [placeResult, setPlaceResult] = useState<Resolved<Place> | null>(null);

  // Ward — our own database, so it tracks the pin closely.
  useEffect(() => {
    if (lat == null || lng == null) return;

    const controller = new AbortController();
    // An answer already in hand skips the wait entirely; the debounce exists to
    // avoid requests, and a cache hit makes no request.
    const delay = peekWard(lat, lng) === undefined ? WARD_DEBOUNCE_MS : 0;

    const timer = setTimeout(() => {
      lookupWard(lat, lng, controller.signal)
        .then((value) => setWardResult({ lat, lng, value, failed: false }))
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setWardResult({ lat, lng, value: null, failed: true });
        });
    }, delay);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [lat, lng]);

  // Road name — third party, so it waits for the pin to settle.
  useEffect(() => {
    if (lat == null || lng == null) return;

    const controller = new AbortController();
    const delay = peekPlace(lat, lng) === undefined ? PLACE_DEBOUNCE_MS : 0;

    const timer = setTimeout(() => {
      reverseGeocode(lat, lng, controller.signal)
        // A missing name is a complete answer, not a failure: `reverseGeocode`
        // already folds "geocoder unreachable" into null, because the reporter
        // cannot act on the difference. So this is never `failed`.
        .then((value) => setPlaceResult({ lat, lng, value, failed: false }))
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setPlaceResult({ lat, lng, value: null, failed: true });
        });
    }, delay);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [lat, lng]);

  return {
    ...resolve(placeResult, lat, lng, peekPlace, "place"),
    ...resolve(wardResult, lat, lng, peekWard, "ward"),
  };
}

/**
 * Folds a stored result, the module cache and the current pin into a value and
 * a status.
 *
 * The cache is read during render, which is a deliberate compromise. It is
 * written only by the lookups above and only ever gains entries, so for a given
 * coordinate it is stable once populated — and reading it here is what stops a
 * pin returning to somewhere it has already been from flashing a spinner over
 * an answer already in memory.
 */
function resolve<T, K extends "place" | "ward">(
  stored: Resolved<T> | null,
  lat: number | null,
  lng: number | null,
  peek: (lat: number, lng: number) => T | null | undefined,
  name: K,
): Record<K, T | null> & Record<`${K}Status`, LookupStatus> {
  const value = (
    lat == null || lng == null ? null : (peek(lat, lng) ?? null)
  ) as T | null;

  let status: LookupStatus;
  let current: T | null;

  if (lat == null || lng == null) {
    status = "idle";
    current = null;
  } else if (peek(lat, lng) !== undefined) {
    status = "done";
    current = value;
  } else if (stored && stored.lat === lat && stored.lng === lng) {
    status = stored.failed ? "error" : "done";
    current = stored.value;
  } else {
    // In flight for this pin. The last known value rides along so the panel
    // shows the previous street rather than emptying out mid-pan.
    status = "loading";
    current = stored?.value ?? null;
  }

  return {
    [name]: current,
    [`${name}Status`]: status,
  } as Record<K, T | null> & Record<`${K}Status`, LookupStatus>;
}
