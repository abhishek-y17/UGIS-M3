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

export const LAYERS = {
  heat: "complaints-heat",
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
