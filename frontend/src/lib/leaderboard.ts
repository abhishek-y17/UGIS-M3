/**
 * Standings (roadmap 6.4/6.5).
 *
 * Ranks, totals and tiers are all computed by the backend in SQL. Nothing here
 * recomputes them — a tier threshold duplicated in the browser is a threshold
 * that will eventually disagree with the one that awarded the points.
 */

export type Tier = "ROOKIE" | "CONTRIBUTOR" | "GUARDIAN" | "CHAMPION";

export type LeaderboardEntry = {
  rank: number;
  userId: string;
  name: string;
  points: number;
  tier: Tier;
};

export type LeaderboardScope = "OVERALL" | "ZONE" | "WARD";

export type LeaderboardPage = {
  scope: LeaderboardScope;
  filter: string | null;
  entries: LeaderboardEntry[];
  page: number;
  size: number;
  totalEntries: number;
  totalPages: number;
  hasMore: boolean;
};

/**
 * Display metadata for a tier.
 *
 * Colour-coded, but never colour alone — each carries a label, so the ladder
 * is readable without relying on distinguishing four hues.
 */
export const TIER_STYLES: Record<
  Tier,
  { label: string; className: string; colorClassName: string; glyph: string }
> = {
  ROOKIE: {
    label: "Rookie",
    className: "bg-tier-rookie/12 text-tier-rookie ring-tier-rookie/25",
    colorClassName: "text-tier-rookie",
    glyph: "●",
  },
  CONTRIBUTOR: {
    label: "Contributor",
    className: "bg-tier-contributor/12 text-tier-contributor ring-tier-contributor/25",
    colorClassName: "text-tier-contributor",
    glyph: "◆",
  },
  GUARDIAN: {
    label: "Guardian",
    className: "bg-tier-guardian/12 text-tier-guardian ring-tier-guardian/25",
    colorClassName: "text-tier-guardian",
    glyph: "⬟",
  },
  CHAMPION: {
    label: "Champion",
    className: "bg-tier-champion/12 text-tier-champion ring-tier-champion/25",
    colorClassName: "text-tier-champion",
    glyph: "♛",
  },
};

/** Thresholds, for the explanatory footer. Mirrors the backend's Tier enum. */
export const TIER_THRESHOLDS: { tier: Tier; from: number; to: number | null }[] =
  [
    { tier: "ROOKIE", from: 0, to: 49 },
    { tier: "CONTRIBUTOR", from: 50, to: 199 },
    { tier: "GUARDIAN", from: 200, to: 499 },
    { tier: "CHAMPION", from: 500, to: null },
  ];

/** A ward, without its geometry — enough to populate the two pickers. */
export type WardOption = {
  id: string;
  wardId: string;
  wardName: string;
  corporation: string;
  corporationId: string;
  zone: string;
  zoneName: string;
  zoneKey: string;
};

export type Scope =
  | { kind: "overall" }
  | { kind: "zone"; zoneKey: string }
  | { kind: "ward"; wardId: string };

export async function fetchLeaderboard(
  scope: Scope,
  page = 0,
  size = 20,
  signal?: AbortSignal,
): Promise<LeaderboardPage> {
  const query = new URLSearchParams({ page: String(page), size: String(size) });
  if (scope.kind === "zone") query.set("zoneKey", scope.zoneKey);
  if (scope.kind === "ward") query.set("wardId", scope.wardId);

  // Standings change whenever anyone files a report, so this is deliberately
  // not force-cached here. What it does now honour is the endpoint's own
  // `s-maxage=60`: the board can be a minute behind, which is shorter than the
  // gap between reports, and switching tabs stops re-running a grouped
  // aggregate on a 0.1-CPU instance every time.
  const res = await fetch(`/api/leaderboard?${query}`, { signal });
  if (!res.ok) throw new Error(`Leaderboard failed (${res.status})`);
  return (await res.json()) as LeaderboardPage;
}

export async function fetchWardOptions(
  signal?: AbortSignal,
): Promise<WardOption[]> {
  const res = await fetch("/api/wards/list", { signal });
  if (!res.ok) throw new Error(`Ward list failed (${res.status})`);
  return ((await res.json()) as { wards: WardOption[] }).wards;
}

/** The distinct zones, derived from the ward list so there is one source. */
export function zonesFrom(wards: WardOption[]) {
  const byKey = new Map<
    string,
    { zoneKey: string; zoneName: string; corporation: string }
  >();
  for (const ward of wards) {
    if (!byKey.has(ward.zoneKey)) {
      byKey.set(ward.zoneKey, {
        zoneKey: ward.zoneKey,
        zoneName: ward.zoneName,
        corporation: ward.corporation,
      });
    }
  }
  return [...byKey.values()].sort(
    (a, b) =>
      a.corporation.localeCompare(b.corporation) ||
      a.zoneName.localeCompare(b.zoneName),
  );
}
