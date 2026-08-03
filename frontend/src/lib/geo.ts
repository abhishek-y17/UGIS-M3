/**
 * Turning a coordinate into something a reporter can recognise.
 *
 * Two independent lookups, deliberately kept apart:
 *
 * - **Ward** comes from our own PostGIS table via `ST_Contains`. It is a local
 *   database hit, it is what the complaint actually gets routed by, and it is
 *   the answer we can stand behind.
 * - **Road name** comes from Nominatim, proxied through our backend. It is the
 *   human-friendly confirmation — "yes, that is my street" — and it is a
 *   nicety. It is rate-limited and can be unavailable.
 *
 * The asymmetry is the whole design: a report is never blocked on the road
 * name, and the picker stays useful showing coordinates plus ward alone.
 */

/** A place name for a coordinate, from the geocoder. */
export type Place = {
  label: string;
  road: string | null;
  area: string | null;
  city: string | null;
  displayName: string | null;
};

/** A ward from our own boundary set. */
export type Ward = {
  wardId: string;
  wardName: string;
  corporation: string;
  zone: string;
  zoneName: string;
};

/**
 * Cache key precision, matched to the backend's.
 *
 * Four decimals is ~11 m here. Coarser than that starts naming the wrong side
 * of a junction; finer stops a nudge of the pin from reusing the entry it just
 * fetched, which is exactly the case this exists for.
 */
function key(lat: number, lng: number): string {
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

/**
 * A small bounded cache.
 *
 * Duplicates the server's on purpose. This one stops a request leaving the
 * browser at all, which matters most while the pin is being nudged; the
 * server's protects the upstream rate limit across every user.
 */
function boundedCache<T>(limit: number) {
  const entries = new Map<string, T>();
  return {
    get(k: string): T | undefined {
      const hit = entries.get(k);
      // Re-insert so the most recently used sits at the end of the iteration
      // order, making the eviction below least-recently-used.
      if (hit !== undefined) {
        entries.delete(k);
        entries.set(k, hit);
      }
      return hit;
    },
    set(k: string, value: T) {
      entries.delete(k);
      entries.set(k, value);
      if (entries.size > limit) {
        const oldest = entries.keys().next();
        if (!oldest.done) entries.delete(oldest.value);
      }
    },
    has(k: string) {
      return entries.has(k);
    },
  };
}

const placeCache = boundedCache<Place | null>(200);
const wardCache = boundedCache<Ward | null>(200);

/**
 * Synchronous cache reads, for deciding whether a lookup is needed at all.
 *
 * `undefined` means "not cached"; `null` means "cached, and the answer is
 * nothing". Callers use these to skip both the debounce and the loading state
 * when the pin returns to somewhere it has already been — otherwise nudging it
 * back and forth flickers a spinner over an answer we already hold.
 */
export function peekPlace(lat: number, lng: number): Place | null | undefined {
  return placeCache.get(key(lat, lng));
}

export function peekWard(lat: number, lng: number): Ward | null | undefined {
  return wardCache.get(key(lat, lng));
}

/**
 * Road/area name for a coordinate.
 *
 * Returns null for "no name available", whether that is because the geocoder
 * had nothing or because it could not be reached. Callers cannot act on the
 * difference, so it is not surfaced as an exception — an unavailable geocoder
 * is an expected state here, not an error.
 */
export async function reverseGeocode(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<Place | null> {
  const k = key(lat, lng);
  const cached = placeCache.get(k);
  if (cached !== undefined) return cached;

  let place: Place | null = null;
  try {
    const res = await fetch(`/api/geocode/reverse?lat=${lat}&lng=${lng}`, {
      signal,
    });
    const body = (await res.json()) as {
      found?: boolean;
      label?: string;
      road?: string | null;
      area?: string | null;
      city?: string | null;
      displayName?: string | null;
    };
    if (res.ok && body.found && body.label) {
      place = {
        label: body.label,
        road: body.road ?? null,
        area: body.area ?? null,
        city: body.city ?? null,
        displayName: body.displayName ?? null,
      };
    }
  } catch (err) {
    // An abort is the caller superseding this lookup, not a failure. Rethrow so
    // it is not cached as "this coordinate has no name".
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    place = null;
  }

  placeCache.set(k, place);
  return place;
}

/**
 * The ward containing a coordinate, or null when it falls outside the GBA area.
 *
 * A null here is meaningful in a way a null place name is not: it means the
 * report cannot be routed, and the picker says so.
 */
export async function lookupWard(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<Ward | null> {
  const k = key(lat, lng);
  const cached = wardCache.get(k);
  if (cached !== undefined) return cached;

  const res = await fetch(`/api/wards/at?lat=${lat}&lng=${lng}`, { signal });
  if (!res.ok) throw new Error(`Ward lookup failed (${res.status})`);

  const body = (await res.json()) as { matched?: boolean; ward?: Ward };
  const ward = body.matched && body.ward ? body.ward : null;
  wardCache.set(k, ward);
  return ward;
}

/** "Ward 25 — Ashokanagar, C.V. Raman Nagar" */
export function formatWard(ward: Ward): string {
  return `Ward ${ward.wardId} — ${ward.wardName}, ${ward.zoneName}`;
}
