"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ComplaintStatus, IssueType } from "@/lib/api";
import { ISSUE_LABELS, STATUS_LABELS, formatCoords, timeAgo } from "@/lib/format";
import { ALL_ISSUE_TYPES, ISSUE_ICON_PATHS, ISSUE_STYLES } from "@/lib/issueStyle";
import {
  BANGALORE_DATA_BOUNDS,
  EMPTY_BOUNDARIES,
  EMPTY_COLLECTION,
  fetchMapFeatures,
  fetchWardBoundaries,
  fetchWardBounds,
  fetchZoneBoundaries,
  type BoundaryCollection,
  type Bounds,
  type FeatureCollection,
  type MapCamera,
} from "@/lib/map";
import { getMapCache, isMapCachePrimed } from "@/lib/mapCache";
import { resolveTheme, useThemeChoice } from "@/lib/theme";
import { useTick } from "@/lib/useTick";
import { FilterDropdown } from "./FilterDropdown";
import { MapLegend } from "./MapLegend";
import { MapView } from "./MapView";
import { InboxIcon, PinIcon, SearchIcon } from "./icons";
import { ButtonLink, Skeleton, StatusPill, cx, inputClass } from "./ui-styles";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; data: FeatureCollection }
  | { kind: "error"; message: string };

type StatusFilter = "ALL" | ComplaintStatus;
type IssueFilter = "ALL" | IssueType;

const STATUS_FILTERS: StatusFilter[] = ["ALL", "REPORTED", "IN_PROGRESS", "RESOLVED"];

/**
 * The map screen: a scrollable report rail beside a full-bleed map, mirroring
 * the NammaPothole layout. On a phone the rail becomes a sheet below the map.
 */
export function MapExplorer() {
  // Seeded from the page-lifetime cache so returning to /map from another tab
  // paints instantly with no skeleton and no refetch. A full reload clears the
  // cache module, which is the only intended way to refresh.
  const [load, setLoad] = useState<Load>(() => {
    const { features } = getMapCache();
    return features ? { kind: "ready", data: features } : { kind: "loading" };
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [issueFilter, setIssueFilter] = useState<IssueFilter>("ALL");
  const [zones, setZones] = useState<BoundaryCollection>(
    () => getMapCache().zones ?? EMPTY_BOUNDARIES,
  );
  const [wards, setWards] = useState<BoundaryCollection>(
    () => getMapCache().wards ?? EMPTY_BOUNDARIES,
  );
  // First visit frames on the ward extent; return visits restore the exact
  // camera below and ignore this.
  const [initialBounds, setInitialBounds] = useState<Bounds | null>(
    () => getMapCache().wardExtent,
  );
  const [needWards, setNeedWards] = useState(() => getMapCache().needWards);
  const listRef = useRef<HTMLUListElement>(null);
  const mapDataControllerRef = useRef<AbortController | null>(null);
  // The exact view the user last left the map on. Captured once at mount so
  // feeding camera updates back into the cache can't change what we pass down.
  const [initialCamera] = useState(() => getMapCache().camera);
  // When restoring from cache, the freshly-created map fires one "load" viewport
  // event for the view we already have data for. Swallow exactly that one so a
  // return visit makes no network request at all.
  const skipNextViewportRef = useRef(isMapCachePrimed());

  const themeChoice = useThemeChoice();
  // `null` until mount; the map is only created once a real theme is known so
  // it never has to swap basemaps on first paint.
  const theme = themeChoice === null ? null : resolveTheme(themeChoice);

  const loadMapFeatures = useCallback((bounds: Bounds) => {
    mapDataControllerRef.current?.abort();
    const controller = new AbortController();
    mapDataControllerRef.current = controller;

    fetchMapFeatures(controller.signal, bounds)
      .then((data) => {
        getMapCache().features = data;
        setLoad({ kind: "ready", data });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLoad({
          kind: "error",
          message:
            err instanceof Error ? err.message : "Could not load map data",
        });
      });
  }, []);

  useEffect(() => {
    // Already loaded once this page load — the cache seeded the state above.
    if (isMapCachePrimed()) return;
    loadMapFeatures(BANGALORE_DATA_BOUNDS);
    return () => mapDataControllerRef.current?.abort();
  }, [loadMapFeatures]);

  const handleViewportChange = useCallback((bounds: Bounds) => {
    if (skipNextViewportRef.current) {
      skipNextViewportRef.current = false;
      return;
    }
    loadMapFeatures(bounds);
  }, [loadMapFeatures]);

  /**
   * Zone outlines and the framing extent — both small, both wanted on first
   * paint, and both non-fatal. Boundaries are context; the map works without
   * them, so a failure here must not take the reports down with it.
   */
  useEffect(() => {
    const cache = getMapCache();
    const controller = new AbortController();
    if (!cache.zones) {
      fetchZoneBoundaries(controller.signal)
        .then((data) => {
          cache.zones = data;
          setZones(data);
        })
        .catch(() => {
          // Non-fatal by design; the map simply draws no zone outlines.
        });
    }
    // Needed only to frame a first visit — skip it entirely once the user has
    // a saved camera to restore to.
    if (!cache.wardExtent && !initialCamera) {
      fetchWardBounds(controller.signal)
        .then((bounds) => {
          cache.wardExtent = bounds;
          setInitialBounds((prev) => prev ?? bounds);
        })
        .catch(() => {
          // Falls back to the fixed Bangalore centre the map was created with.
        });
    }
    return () => controller.abort();
  }, [initialCamera]);

  /**
   * Ward outlines are an order of magnitude larger than the zones and are not
   * drawn until the map is zoomed well in, so they are only fetched once it
   * gets there. A visit that never zooms in never downloads them.
   */
  useEffect(() => {
    if (!needWards) return;
    const cache = getMapCache();
    // Already fetched this page load — the state initializer seeded it from cache.
    if (cache.wards) return;
    const controller = new AbortController();
    fetchWardBoundaries(controller.signal)
      .then((data) => {
        cache.wards = data;
        setWards(data);
      })
      .catch(() => {
        // Non-fatal; zone outlines still carry the shape.
      });
    return () => controller.abort();
  }, [needWards]);

  // Fires on every zoom frame, so it must stay cheap and idempotent — setting
  // a boolean that is already true is a no-op in React.
  const requestWards = useCallback(() => {
    getMapCache().needWards = true;
    setNeedWards(true);
  }, []);

  // The map settled on a new view — remember it verbatim so a return visit
  // restores exactly this position. Cache-only: nothing here re-renders.
  const handleCameraChange = useCallback((camera: MapCamera) => {
    getMapCache().camera = camera;
  }, []);

  const data = load.kind === "ready" ? load.data : EMPTY_COLLECTION;
  const counts = useMemo(() => countFilters(data), [data]);

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    return data.features.filter((f) => {
      const p = f.properties;
      const matchesQuery =
        !q ||
        p.trackingId.includes(q) ||
        ISSUE_LABELS[p.issueType].toUpperCase().includes(q);
      const matchesStatus = statusFilter === "ALL" || p.status === statusFilter;
      const matchesIssue = issueFilter === "ALL" || p.issueType === issueFilter;
      return matchesQuery && matchesStatus && matchesIssue;
    });
  }, [data, issueFilter, query, statusFilter]);

  const filteredData = useMemo<FeatureCollection>(() => ({
    type: "FeatureCollection",
    features: filtered,
  }), [filtered]);

  const hasFilters = query.trim() !== "" || statusFilter !== "ALL" || issueFilter !== "ALL";
  const hasSearch = query.trim() !== "";

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-4rem)] lg:flex-row">
      {/* Rail */}
      <aside className="order-2 flex w-full shrink-0 flex-col border-border lg:order-1 lg:w-[380px] lg:border-r xl:w-[420px]">
        <div className="border-b border-border p-4">
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted">
              <SearchIcon className="size-4" />
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by code or issue type"
              aria-label="Search reports"
              className={cx(inputClass, "pl-10")}
            />
          </div>

          <div className="mt-4 flex gap-2">
            <FilterDropdown
              label="Status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={STATUS_FILTERS.map((status) => ({
                value: status,
                label: status === "ALL" ? "All" : STATUS_LABELS[status],
                count: status === "ALL" ? data.features.length : counts.status[status],
              }))}
            />
            <FilterDropdown
              label="Issue"
              value={issueFilter}
              onChange={setIssueFilter}
              options={[
                { value: "ALL" as const, label: "All issues", count: data.features.length },
                ...ALL_ISSUE_TYPES.map((type) => ({
                  value: type,
                  label: ISSUE_LABELS[type],
                  count: counts.issue[type],
                  icon: <IssueDot type={type} />,
                })),
              ]}
            />
          </div>
        </div>

        <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
          <h2 className="font-semibold tracking-tight">Reports</h2>
          <span className="text-sm text-muted">
            {load.kind === "ready" ? `${filtered.length} shown` : "…"}
          </span>
        </div>

        <ul
          ref={listRef}
          className="flex-1 divide-y divide-border overflow-y-auto lg:min-h-0"
        >
          {load.kind === "loading" &&
            Array.from({ length: 5 }, (_, i) => (
              <li key={i} className="flex items-center gap-3 p-4">
                <Skeleton className="size-12 shrink-0 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-3 w-40" />
                </div>
              </li>
            ))}

          {load.kind === "error" && (
            <li className="p-6 text-center text-sm text-muted">
              {load.message}
            </li>
          )}

          {load.kind === "ready" && filtered.length === 0 && (
            <li className="px-6 py-14 text-center">
              <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                <InboxIcon />
              </span>
              <p className="font-medium">
                {hasSearch
                  ? "Nothing matches that search"
                  : hasFilters
                    ? "No reports match these filters"
                    : "No reports yet"}
              </p>
              <p className="mt-1.5 text-sm text-muted">
                {hasFilters
                  ? "Try a different status, issue type, tracking code, or area."
                  : "The first report will appear here the moment it's submitted."}
              </p>
              {!hasFilters && (
                <ButtonLink href="/report" className="mt-5">
                  Report the first issue
                </ButtonLink>
              )}
            </li>
          )}

          {load.kind === "ready" &&
            filtered.map((feature) => (
              <ReportRow
                key={feature.properties.trackingId}
                feature={feature}
                selected={feature.properties.trackingId === selectedId}
              />
            ))}
        </ul>

        <div className="border-t border-border p-4">
          <ButtonLink href="/report" size="lg" className="w-full">
            Report an issue
          </ButtonLink>
        </div>
      </aside>

      {/* Map */}
      <div className="relative order-1 h-[52vh] w-full lg:order-2 lg:h-auto lg:flex-1">
        {theme === null ? (
          <div className="skeleton size-full" />
        ) : (
          <MapView
            data={filteredData}
            zones={zones}
            wards={wards}
            initialBounds={initialBounds}
            initialCamera={initialCamera}
            onNeedWards={requestWards}
            onViewportChange={handleViewportChange}
            onCameraChange={handleCameraChange}
            theme={theme}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
        )}

        {load.kind === "ready" && (
          <div className="pointer-events-none absolute left-4 top-4 z-10">
            <span className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-border bg-background/90 px-3.5 py-2 text-sm shadow-[var(--shadow-card)] backdrop-blur">
              <span className="size-2 rounded-full bg-primary" aria-hidden />
              <strong className="font-semibold tabular-nums">
                {filtered.length}
              </strong>
              <span className="text-muted">
                {filtered.length === data.features.length
                  ? data.features.length === 1 ? "report" : "reports"
                  : `of ${data.features.length}`}
              </span>
            </span>
          </div>
        )}

        {/* Bottom-left: clear of the zoom and geolocate controls, which sit
            bottom-right, and of the count pill top-left. */}
        <MapLegend className="absolute bottom-4 left-4 z-10 w-44" />
      </div>
    </div>
  );
}

function IssueDot({ type }: { type: IssueType }) {
  const { color, icon } = ISSUE_STYLES[type];

  return (
    <span
      className="flex size-5 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ring-black/10"
      style={{ background: color }}
      aria-hidden
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="#ffffff"
        strokeWidth={2.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-3"
        dangerouslySetInnerHTML={{ __html: ISSUE_ICON_PATHS[icon] ?? "" }}
      />
    </span>
  );
}

function countFilters(data: FeatureCollection) {
  const status = Object.fromEntries(
    STATUS_FILTERS.filter((s): s is ComplaintStatus => s !== "ALL").map((s) => [s, 0]),
  ) as Record<ComplaintStatus, number>;
  const issue = Object.fromEntries(ALL_ISSUE_TYPES.map((type) => [type, 0])) as Record<
    IssueType,
    number
  >;

  for (const feature of data.features) {
    status[feature.properties.status] += 1;
    issue[feature.properties.issueType] += 1;
  }

  return { status, issue };
}

function ReportRow({
  feature,
  selected,
}: {
  feature: FeatureCollection["features"][number];
  selected: boolean;
}) {
  const p = feature.properties;
  const tick = useTick();
  const relative = tick === null ? null : timeAgo(p.createdAt);
  const [lng, lat] = feature.geometry.coordinates;

  return (
    <li>
      <Link
        href={`/track/${encodeURIComponent(p.trackingId)}`}
        aria-current={selected}
        className={cx(
          "flex w-full items-center gap-3 p-4 text-left transition-colors",
          selected ? "bg-primary-soft" : "hover:bg-surface-muted",
        )}
      >
        <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-surface-muted">
          {p.thumbnailUrl ? (
            // next/image: the rail loads a ~48px WebP through the optimizer
            // instead of the full photo, and off-screen rows aren't fetched
            // until scrolled into view.
            <Image
              src={p.thumbnailUrl}
              alt=""
              fill
              sizes="48px"
              className="object-cover"
            />
          ) : (
            <span className="flex size-full items-center justify-center text-muted/50">
              <PinIcon className="size-5" />
            </span>
          )}
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="font-mono text-sm font-medium">{p.trackingId}</span>
            <span className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[0.7rem] text-muted">
              {ISSUE_LABELS[p.issueType]}
            </span>
          </span>
          <span className="mt-1 block truncate text-xs text-muted">
            {p.addressText ?? formatCoords(lat, lng)}
          </span>
          {relative && (
            <span className="mt-0.5 block text-xs text-muted/80">{relative}</span>
          )}
        </span>

        <StatusPill status={p.status} className="shrink-0" />
      </Link>
    </li>
  );
}
