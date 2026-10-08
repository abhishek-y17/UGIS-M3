import type {
  FeatureCollection as GeoJsonFeatureCollection,
  MultiPolygon,
  Polygon,
} from "geojson";

import type { ComplaintStatus, IssueType } from "./api";

/** Bangalore. Zoom 11 covers the city without losing street context. */
export const BANGALORE: { center: [number, number]; zoom: number } = {
  center: [77.5946, 12.9716],
  zoom: 10.6,
};

/** Hard pan fence: keep the map in India instead of loading irrelevant world tiles. */
export const INDIA_MAX_BOUNDS: Bounds = [
  [67.5, 5.5],
  [98.5, 37.8],
];

/** Low enough to see India, high enough to avoid the whole-world view. */
export const INDIA_MIN_ZOOM = 4.4;

/** First report query: enough around Bengaluru to include all seeded/reportable wards. */
export const BANGALORE_DATA_BOUNDS: Bounds = [
  [77.1, 12.55],
  [78.2, 13.35],
];

/**
 * CARTO's free GL basemaps — the same pair NammaPothole uses. Attribution is
 * carried in the style itself and rendered by MapLibre's attribution control.
 */
export const BASEMAPS = {
  light: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
  dark: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
} as const;

export const SOURCE_ID = "complaints";
export const HOTSPOT_SOURCE_ID = "hotspots";
export const ZONE_SOURCE_ID = "zones";
export const WARD_SOURCE_ID = "wards";

export const LAYERS = {
  // Boundaries are inserted beneath the basemap's own labels, so they sit
  // under everything that carries data. Context, not content.
  zoneHalo: "zones-outline-halo",
  zoneOutline: "zones-outline",
  wardHalo: "wards-outline-halo",
  wardOutline: "wards-outline",
  heat: "complaints-heat",
  // A soft radial glow, not an outline — see MapView for why.
  hotspotGlow: "hotspots-glow",
  clusters: "complaints-clusters",
  clusterCount: "complaints-cluster-count",
  point: "complaints-point",
  pointIcon: "complaints-point-icon",
} as const;

/**
 * Zoom at which individual wards start to appear.
 *
 * 369 outlines at city zoom is a grey mesh that hides the reports underneath —
 * the whole point of the layer is lost. Zones carry the shape until there is
 * enough room for wards to mean something, which is around neighbourhood zoom.
 */
export const WARD_MIN_ZOOM = 11.2;

/** Fetched slightly before they are drawn, so crossing the threshold is not a wait. */
export const WARD_FETCH_ZOOM = WARD_MIN_ZOOM - 0.8;

export type MapFeatureProperties = {
  trackingId: string;
  issueType: IssueType;
  status: ComplaintStatus;
  addressText: string | null;
  thumbnailUrl: string | null;
  createdAt: string;
};

export type FeatureCollection = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    geometry: { type: "Point"; coordinates: [number, number] };
    properties: MapFeatureProperties;
  }[];
};

export const EMPTY_COLLECTION: FeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

/**
 * A hotspot found by DBSCAN in PostGIS (roadmap 2.4).
 *
 * Distinct from the heatmap, which is a rendering of density and changes with
 * zoom. A hotspot is computed from the data once, has a member count and a real
 * extent in metres, and is the same whatever the map is doing.
 */
export type HotspotProperties = {
  hotspotId: string;
  rank: number;
  reportCount: number;
  openCount: number;
  dominantIssue: IssueType;
  radiusMeters: number;
  latestAt: string;
};

export type HotspotCollection = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    geometry: { type: "Point"; coordinates: [number, number] };
    properties: HotspotProperties;
  }[];
};

export const EMPTY_HOTSPOTS: HotspotCollection = {
  type: "FeatureCollection",
  features: [],
};

/** Fetches map data through the same-origin proxy. */
export async function fetchMapFeatures(
  signal?: AbortSignal,
  bounds?: Bounds,
): Promise<FeatureCollection> {
  const query = new URLSearchParams();
  if (bounds) {
    query.set("minLng", String(bounds[0][0]));
    query.set("minLat", String(bounds[0][1]));
    query.set("maxLng", String(bounds[1][0]));
    query.set("maxLat", String(bounds[1][1]));
  }
  const qs = query.toString();
  // No `cache` override: the endpoint now ships `s-maxage=60`, so panning
  // back over ground already covered is answered by the CDN (and often the
  // browser's own memory cache) instead of re-running the spatial query.
  const res = await fetch(`/api/complaints/geojson${qs ? `?${qs}` : ""}`, {
    signal,
  });
  if (!res.ok) throw new Error(`Map data failed (${res.status})`);
  return (await res.json()) as FeatureCollection;
}

/** Ward and zone outlines. Polygons, so only the shape and a label matter. */
export type BoundaryProperties = {
  zone?: string;
  zoneName?: string;
  corporation?: string;
  wardId?: string;
  wardName?: string;
  wardCount?: number;
};

/**
 * The real GeoJSON types rather than a hand-written shape: MapLibre's
 * `setData` is typed against them, and an approximation here would only be
 * assignable via a cast — which is how a genuinely wrong geometry gets in.
 */
export type BoundaryCollection = GeoJsonFeatureCollection<
  Polygon | MultiPolygon,
  BoundaryProperties
>;

export const EMPTY_BOUNDARIES: BoundaryCollection = {
  type: "FeatureCollection",
  features: [],
};

/** [[west, south], [east, north]] — the shape MapLibre's fitBounds takes. */
export type Bounds = [[number, number], [number, number]];

/**
 * An exact map camera, captured after the user settles on a view.
 *
 * Stored and restored verbatim so returning to the map lands on the identical
 * position — no `fitBounds` re-fit, which re-applies padding every time and
 * makes the view creep outward on each round trip.
 */
export type MapCamera = {
  center: [number, number];
  zoom: number;
  bearing: number;
  pitch: number;
};

export async function fetchZoneBoundaries(
  signal?: AbortSignal,
): Promise<BoundaryCollection> {
  const res = await fetch("/api/wards/zones/geojson", { signal });
  if (!res.ok) throw new Error(`Zone boundaries failed (${res.status})`);
  return (await res.json()) as BoundaryCollection;
}

export async function fetchWardBoundaries(
  signal?: AbortSignal,
): Promise<BoundaryCollection> {
  const res = await fetch("/api/wards/geojson", { signal });
  if (!res.ok) throw new Error(`Ward boundaries failed (${res.status})`);
  return (await res.json()) as BoundaryCollection;
}

/**
 * The extent of the ward set, for framing the map on open.
 *
 * Read from the data rather than hard-coded, so the framing follows the
 * boundaries if they are ever reloaded with a different footprint.
 */
export async function fetchWardBounds(signal?: AbortSignal): Promise<Bounds> {
  const res = await fetch("/api/wards/extent", { signal });
  if (!res.ok) throw new Error(`Ward extent failed (${res.status})`);
  const e = (await res.json()) as {
    minLng: number;
    minLat: number;
    maxLng: number;
    maxLat: number;
  };
  return [
    [e.minLng, e.minLat],
    [e.maxLng, e.maxLat],
  ];
}

export async function fetchHotspots(
  signal?: AbortSignal,
): Promise<HotspotCollection> {
  const res = await fetch("/api/complaints/hotspots", { signal });
  if (!res.ok) throw new Error(`Hotspots failed (${res.status})`);
  return (await res.json()) as HotspotCollection;
}
