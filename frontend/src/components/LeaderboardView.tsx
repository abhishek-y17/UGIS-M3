"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  fetchLeaderboard,
  fetchWardOptions,
  zonesFrom,
  TIER_STYLES,
  TIER_THRESHOLDS,
  type LeaderboardPage,
  type Scope,
  type WardOption,
} from "@/lib/leaderboard";
import { AlertIcon, InboxIcon } from "./icons";
import { Button, Card, EmptyState, Skeleton, cx, inputClass } from "./ui";

const PAGE_SIZE = 20;

type TabKey = "overall" | "zone" | "ward";

const TABS: { key: TabKey; label: string }[] = [
  { key: "overall", label: "Overall" },
  { key: "zone", label: "Zone" },
  { key: "ward", label: "Ward" },
];

/**
 * The standings (roadmap 6.5).
 *
 * <p>Three boards over the same ledger. The zone and ward tabs are not filters
 * applied to the overall list — they are separate aggregations, because a
 * citizen's score in a zone counts only what they earned there. Someone can top
 * their ward and sit mid-table overall, which is the entire reason a local
 * board is worth having.
 */
export function LeaderboardView() {
  const [tab, setTab] = useState<TabKey>("overall");
  const [zoneKey, setZoneKey] = useState<string>("");
  const [wardId, setWardId] = useState<string>("");
  const [page, setPage] = useState(0);

  const [wards, setWards] = useState<WardOption[]>([]);

  /**
   * The last completed fetch, tagged with the board it was for.
   *
   * Tagging is what lets `board`, `loading` and `error` all be derived at render
   * rather than stored. Storing them would mean an effect clearing state the
   * moment the tab changes — a synchronous setState inside an effect body, and
   * the cascading re-render that comes with it.
   */
  const [result, setResult] = useState<{
    key: string;
    board?: LeaderboardPage;
    error?: string;
  } | null>(null);

  const zones = useMemo(() => zonesFrom(wards), [wards]);

  // The pickers need names for 369 wards; the boundaries are irrelevant here,
  // so this hits the list endpoint rather than the GeoJSON one.
  useEffect(() => {
    const controller = new AbortController();
    fetchWardOptions(controller.signal)
      .then(setWards)
      .catch(() => {
        // A missing ward list only costs the two filtered tabs; the overall
        // board is unaffected, so this is not surfaced as a page error.
      });
    return () => controller.abort();
  }, []);

  const scope: Scope | null = useMemo(() => {
    if (tab === "overall") return { kind: "overall" };
    if (tab === "zone") return zoneKey ? { kind: "zone", zoneKey } : null;
    return wardId ? { kind: "ward", wardId } : null;
  }, [tab, zoneKey, wardId]);

  /** Identifies exactly which board is being shown, so a stale reply is ignored. */
  const scopeKey = useMemo(
    () => (scope ? `${JSON.stringify(scope)}#${page}` : null),
    [scope, page],
  );

  useEffect(() => {
    if (!scope || scopeKey === null) return;

    const controller = new AbortController();
    fetchLeaderboard(scope, page, PAGE_SIZE, controller.signal)
      .then((next) => setResult({ key: scopeKey, board: next }))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setResult({
          key: scopeKey,
          error: "Standings couldn't be loaded. Try again in a moment.",
        });
      });

    return () => controller.abort();
  }, [scope, page, scopeKey]);

  const current = scopeKey !== null && result?.key === scopeKey ? result : null;
  const board = current?.board ?? null;
  const error = current?.error ?? null;
  // Nothing to show for this board yet, and a board is expected: in flight.
  const loading = scopeKey !== null && current === null;

  const switchTab = useCallback((next: TabKey) => {
    setTab(next);
    setPage(0);
  }, []);

  return (
    <div className="space-y-6">
      {/* Tabs. The active one is marked with a filled pill rather than colour
          alone, matching how the site nav distinguishes the current page. */}
      <div
        role="tablist"
        aria-label="Leaderboard scope"
        className="flex gap-1 rounded-xl border border-border bg-surface-muted/60 p-1"
      >
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            data-testid={`leaderboard-tab-${key}`}
            onClick={() => switchTab(key)}
            className={cx(
              "min-h-11 flex-1 rounded-lg px-3 text-sm font-medium transition-all duration-200",
              tab === key
                ? "bg-surface text-foreground shadow-[var(--shadow-card)]"
                : "text-muted hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "zone" && (
        <Picker
          id="zone-select"
          label="Choose a zone"
          value={zoneKey}
          onChange={(v) => {
            setZoneKey(v);
            setPage(0);
          }}
          placeholder="Select a zone…"
          testId="zone-select"
        >
          {zones.map((zone) => (
            <option key={zone.zoneKey} value={zone.zoneKey}>
              {zone.zoneName} · {zone.corporation}
            </option>
          ))}
        </Picker>
      )}

      {tab === "ward" && (
        <Picker
          id="ward-select"
          label="Choose a ward"
          value={wardId}
          onChange={(v) => {
            setWardId(v);
            setPage(0);
          }}
          placeholder="Select a ward…"
          testId="ward-select"
        >
          {/* Grouped by corporation because ward numbers restart per
              corporation — an ungrouped list would show several "Ward 2"s. */}
          {groupByCorporation(wards).map(([corporation, list]) => (
            <optgroup key={corporation} label={corporation}>
              {list.map((ward) => (
                <option key={ward.id} value={ward.id}>
                  Ward {ward.wardId} — {ward.wardName}
                </option>
              ))}
            </optgroup>
          ))}
        </Picker>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-primary/30 bg-primary-soft p-3.5"
        >
          <span className="mt-0.5 shrink-0 text-primary">
            <AlertIcon className="size-5" />
          </span>
          <p className="text-sm">{error}</p>
        </div>
      )}

      {!scope && !error && (
        <Card>
          <EmptyState
            icon={<InboxIcon className="size-6" />}
            title={tab === "zone" ? "Pick a zone" : "Pick a ward"}
            description={`Standings are counted separately for each ${tab}, so choose one to see who is contributing there.`}
          />
        </Card>
      )}

      {scope && loading && <BoardSkeleton />}

      {scope && !loading && board && board.entries.length === 0 && !error && (
        <Card>
          <EmptyState
            icon={<InboxIcon className="size-6" />}
            title="No points awarded yet"
            description="Points are earned by filing reports with a phone number. Nobody has earned any here yet — this board fills up as people report."
          />
        </Card>
      )}

      {scope && !loading && board && board.entries.length > 0 && (
        <>
          <Card className="divide-y divide-border overflow-hidden">
            <ol data-testid="leaderboard-list">
              {board.entries.map((entry) => {
                const tier = TIER_STYLES[entry.tier];
                return (
                  <li
                    key={entry.userId}
                    className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0 sm:gap-4 sm:px-5"
                  >
                    <span
                      className={cx(
                        "w-8 shrink-0 text-right font-mono text-sm tabular-nums sm:w-10 sm:text-base",
                        entry.rank <= 3 ? "font-bold text-primary" : "text-muted",
                      )}
                      aria-label={`Rank ${entry.rank}`}
                    >
                      {entry.rank}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium sm:text-[0.95rem]">
                        {entry.name}
                      </p>
                      <span
                        className={cx(
                          "mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
                          tier.className,
                        )}
                      >
                        {tier.label}
                      </span>
                    </div>

                    <span className="shrink-0 text-right">
                      <span className="block font-mono text-sm font-semibold tabular-nums sm:text-base">
                        {entry.points.toLocaleString("en-IN")}
                      </span>
                      <span className="text-xs text-muted">points</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </Card>

          {(board.page > 0 || board.hasMore) && (
            <div className="flex items-center justify-between gap-3">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={board.page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs text-muted">
                Page {board.page + 1} of {Math.max(1, board.totalPages)}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!board.hasMore}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}

      <Card className="p-4">
        <h2 className="text-sm font-medium">How points work</h2>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">
          Filing a report earns 10 points. Points for confirmed reports and for
          cleaning up an issue are designed but not yet awarded — those arrive
          with photo verification and the cleanup flow.
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TIER_THRESHOLDS.map(({ tier, from, to }) => (
            <div key={tier} className="rounded-lg bg-surface-muted/60 p-2.5">
              <dt
                className={cx(
                  "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
                  TIER_STYLES[tier].className,
                )}
              >
                {TIER_STYLES[tier].label}
              </dt>
              <dd className="mt-1.5 font-mono text-xs text-muted">
                {to === null ? `${from}+` : `${from}–${to}`}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          Reports filed without a phone number stay anonymous and earn no
          points — there is no account to credit them to.
        </p>
      </Card>
    </div>
  );
}

function Picker({
  id,
  label,
  value,
  onChange,
  placeholder,
  testId,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        data-testid={testId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        // min-h-11 keeps it a comfortable tap target on a phone.
        className={cx(inputClass, "min-h-11")}
      >
        <option value="">{placeholder}</option>
        {children}
      </select>
    </div>
  );
}

function BoardSkeleton() {
  return (
    <Card className="divide-y divide-border overflow-hidden">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3.5 sm:px-5">
          <Skeleton className="size-6 shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-20" />
          </div>
          <Skeleton className="h-4 w-12 shrink-0" />
        </div>
      ))}
    </Card>
  );
}

function groupByCorporation(wards: WardOption[]): [string, WardOption[]][] {
  const groups = new Map<string, WardOption[]>();
  for (const ward of wards) {
    const list = groups.get(ward.corporation) ?? [];
    list.push(ward);
    groups.set(ward.corporation, list);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}
