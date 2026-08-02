"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ISSUE_LABELS, formatCoords, timeAgo } from "@/lib/format";
import {
  EMPTY_BOUNDARIES,
  EMPTY_COLLECTION,
  EMPTY_HOTSPOTS,
  fetchHotspots,
  fetchMapFeatures,
  fetchWardBoundaries,
  fetchWardBounds,
  fetchZoneBoundaries,
  type BoundaryCollection,
  type Bounds,
  type FeatureCollection,
  type HotspotCollection,
} from "@/lib/map";
import { resolveTheme, useThemeChoice } from "@/lib/theme";
import { useTick } from "@/lib/useTick";
import { MapView } from "./MapView";
import { InboxIcon, PinIcon, SearchIcon } from "./icons";
import { ButtonLink, Skeleton, StatusPill, cx, inputClass } from "./ui";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; data: FeatureCollection }
  | { kind: "error"; message: string };

/**
 * The map screen: a scrollable report rail beside a full-bleed map, mirroring
 * the NammaPothole layout. On a phone the rail becomes a sheet below the map.
 */
export function MapExplorer() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [hotspots, setHotspots] = useState<HotspotCollection>(EMPTY_HOTSPOTS);
  const [showHotspots, setShowHotspots] = useState(true);
  const [focus, setFocus] = useState<{
    center: [number, number];
    token: number;
  } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [zones, setZones] = useState<BoundaryCollection>(EMPTY_BOUNDARIES);
  const [wards, setWards] = useState<BoundaryCollection>(EMPTY_BOUNDARIES);
  const [initialBounds, setInitialBounds] = useState<Bounds | null>(null);
  const [needWards, setNeedWards] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);

  const themeChoice = useThemeChoice();
  // `null` until mount; the map is only created once a real theme is known so
  // it never has to swap basemaps on first paint.
  const theme = themeChoice === null ? null : resolveTheme(themeChoice);

  useEffect(() => {
    const controller = new AbortController();
    fetchMapFeatures(controller.signal)
      .then((data) => setLoad({ kind: "ready", data }))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLoad({
          kind: "error",
          message:
            err instanceof Error ? err.message : "Could not load map data",
        });
      });
    return () => controller.abort();
  }, []);

  /**
   * Hotspots load separately from reports. They are a secondary overlay, so a
   * failure here leaves the map fully usable rather than taking it down — an
   * empty collection simply draws no rings.
   */
  useEffect(() => {
    const controller = new AbortController();
    fetchHotspots(controller.signal)
      .then(setHotspots)
      .catch(() => {
        // Non-fatal by design; see above.
      });
    return () => controller.abort();
  }, []);

  /**
   * Zone outlines and the framing extent — both small, both wanted on first
   * paint, and both non-fatal. Boundaries are context; the map works without
   * them, so a failure here must not take the reports down with it.
   */
  useEffect(() => {
    const controller = new AbortController();
    fetchZoneBoundaries(controller.signal)
      .then(setZones)
      .catch(() => {
        // Non-fatal by design; the map simply draws no zone outlines.
      });
    fetchWardBounds(controller.signal)
      .then(setInitialBounds)
      .catch(() => {
        // Falls back to the fixed Bangalore centre the map was created with.
      });
    return () => controller.abort();
  }, []);

  /**
   * Ward outlines are an order of magnitude larger than the zones and are not
   * drawn until the map is zoomed well in, so they are only fetched once it
   * gets there. A visit that never zooms in never downloads them.
   */
  useEffect(() => {
    if (!needWards) return;
    const controller = new AbortController();
    fetchWardBoundaries(controller.signal)
      .then(setWards)
      .catch(() => {
        // Non-fatal; zone outlines still carry the shape.
      });
    return () => controller.abort();
  }, [needWards]);

  // Fires on every zoom frame, so it must stay cheap and idempotent — setting
  // a boolean that is already true is a no-op in React.
  const requestWards = useCallback(() => setNeedWards(true), []);

  const data = load.kind === "ready" ? load.data : EMPTY_COLLECTION;

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    if (!q) return data.features;
    return data.features.filter((f) => {
      const p = f.properties;
      return (
        p.trackingId.includes(q) ||
        (p.addressText ?? "").toUpperCase().includes(q) ||
        ISSUE_LABELS[p.issueType].toUpperCase().includes(q)
      );
    });
  }, [data, query]);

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
              placeholder="Search by code, area, or type"
              aria-label="Search reports"
              className={cx(inputClass, "pl-10")}
            />
          </div>
        </div>

        {hotspots.features.length > 0 && (
          <section
            aria-label="Hotspots"
            data-testid="hotspot-panel"
            className="border-b border-border px-4 py-3"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 font-semibold tracking-tight">
                <span
                  className="size-2.5 shrink-0 rounded-full ring-2 ring-[#f59e0b]"
                  aria-hidden
                />
                {hotspots.features.length}{" "}
                {hotspots.features.length === 1 ? "hotspot" : "hotspots"}
              </h2>
              <button
                type="button"
                role="switch"
                aria-checked={showHotspots}
                onClick={() => setShowHotspots((on) => !on)}
                className="rounded-lg px-2 py-1 text-sm text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
              >
                {showHotspots ? "Hide" : "Show"}
              </button>
            </div>

            <p className="mt-1 text-xs leading-relaxed text-muted">
              Places where reports cluster together, found by density in
              PostGIS — not the same as the heat glow, which just shows where
              pins are dense at this zoom.
            </p>

            <ul className="mt-2.5 space-y-1">
              {hotspots.features.map((h) => (
                <li key={h.properties.hotspotId}>
                  <button
                    type="button"
                    onClick={() =>
                      setFocus({
                        center: h.geometry.coordinates,
                        token: Date.now(),
                      })
                    }
                    className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-surface-muted"
                  >
                    <span className="font-semibold tabular-nums">
                      {h.properties.reportCount}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-muted">
                      {ISSUE_LABELS[h.properties.dominantIssue]} · within{" "}
                      {h.properties.radiusMeters} m
                    </span>
                    {h.properties.openCount > 0 && (
                      <span className="shrink-0 text-xs text-muted">
                        {h.properties.openCount} open
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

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
                {query ? "Nothing matches that search" : "No reports yet"}
              </p>
              <p className="mt-1.5 text-sm text-muted">
                {query
                  ? "Try a tracking code, area, or issue type."
                  : "The first report will appear here the moment it's submitted."}
              </p>
              {!query && (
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
                onSelect={setSelectedId}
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
            data={data}
            hotspots={hotspots}
            showHotspots={showHotspots}
            zones={zones}
            wards={wards}
            initialBounds={initialBounds}
            onNeedWards={requestWards}
            focus={focus}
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
                {data.features.length}
              </strong>
              <span className="text-muted">
                {data.features.length === 1 ? "report" : "reports"}
              </span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function ReportRow({
  feature,
  selected,
  onSelect,
}: {
  feature: FeatureCollection["features"][number];
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const p = feature.properties;
  const tick = useTick();
  const relative = tick === null ? null : timeAgo(p.createdAt);
  const [lng, lat] = feature.geometry.coordinates;

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(p.trackingId)}
        aria-current={selected}
        className={cx(
          "flex w-full items-center gap-3 p-4 text-left transition-colors",
          selected ? "bg-primary-soft" : "hover:bg-surface-muted",
        )}
      >
        <span className="size-12 shrink-0 overflow-hidden rounded-lg bg-surface-muted">
          {p.thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={p.thumbnailUrl}
              alt=""
              loading="lazy"
              className="size-full object-cover"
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
      </button>

      {selected && (
        <div className="animate-fade px-4 pb-4">
          <Link
            href={`/track/${p.trackingId}`}
            className="text-sm font-medium text-primary hover:underline"
          >
            View full report →
          </Link>
        </div>
      )}
    </li>
  );
}
