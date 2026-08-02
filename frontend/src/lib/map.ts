import type { ComplaintStatus, IssueType } from "./api";

/** Bangalore. Zoom 11 covers the city without losing street context. */
export const BANGALORE: { center: [number, number]; zoom: number } = {
  center: [77.5946, 12.9716],
  zoom: 10.6,
};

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

export const LAYERS = {
  heat: "complaints-heat",
  // Sits below everything else so a cluster bubble lands inside its ring.
  hotspotRing: "hotspots-ring",
  clusters: "complaints-clusters",
  clusterCount: "complaints-cluster-count",
  point: "complaints-point",
} as const;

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
): Promise<FeatureCollection> {
  const res = await fetch("/api/complaints/geojson", {
    signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Map data failed (${res.status})`);
  return (await res.json()) as FeatureCollection;
}

export async function fetchHotspots(
  signal?: AbortSignal,
): Promise<HotspotCollection> {
  const res = await fetch("/api/complaints/hotspots", {
    signal,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Hotspots failed (${res.status})`);
  return (await res.json()) as HotspotCollection;
}
