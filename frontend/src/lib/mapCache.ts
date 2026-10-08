import type {
  BoundaryCollection,
  Bounds,
  FeatureCollection,
  MapCamera,
} from "./map";

/**
 * In-memory cache for the map screen, scoped to the life of the page.
 *
 * `MapExplorer` is the entire body of `/map`, so a client-side navigation to
 * another tab unmounts it and drops all of its state — coming back re-runs the
 * initial spatial query and the boundary fetches with the loading skeleton
 * showing again. This module object survives that navigation (the JS module
 * stays loaded) and is wiped by a full browser reload, which is exactly the
 * intended "reload is the only refresh" behaviour: no button, no TTL, no
 * background revalidation.
 */
type MapCache = {
  /** The most recently fetched map features (initial load or any viewport change). */
  features: FeatureCollection | null;
  /**
   * The exact camera the user last settled on. `null` until they move the map —
   * a first visit frames itself on `wardExtent` instead. Restored verbatim so
   * navigating back and forth never re-fits or shifts the view.
   */
  camera: MapCamera | null;
  zones: BoundaryCollection | null;
  wards: BoundaryCollection | null;
  /** Result of `fetchWardBounds` — the framing extent for a genuine first visit. */
  wardExtent: Bounds | null;
  /** Whether the map has zoomed in far enough to want ward outlines. */
  needWards: boolean;
};

const cache: MapCache = {
  features: null,
  camera: null,
  zones: null,
  wards: null,
  wardExtent: null,
  needWards: false,
};

export function getMapCache(): MapCache {
  return cache;
}

/**
 * True once the initial map features have been loaded at least once this page
 * load — the single signal that the initial fetch burst should be skipped.
 */
export function isMapCachePrimed(): boolean {
  return cache.features !== null;
}
