"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  fetchLeaderboard,
  fetchWardOptions,
  zonesFrom,
  TIER_STYLES,
  TIER_THRESHOLDS,
  type LeaderboardEntry,
  type LeaderboardPage,
  type Scope,
  type Tier,
  type WardOption,
} from "@/lib/leaderboard";
import { getMyPoints, type MyPoints } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { AlertIcon, InboxIcon, TrophyIcon } from "./icons";
import { Button, Card, EmptyState, Skeleton, cx, inputClass } from "./ui-styles";

const PAGE_SIZE = 10;
const TOP_N = 100;

/**
 * Where the Zone / Ward pickers land before the visitor picks — so those tabs
 * open on a populated board instead of a "pick a zone" dead end. Chosen once
 * from the busiest boards; nothing here recomputes it. Matched by stable
 * corporation + ward number rather than a row id, so a database reseed can't
 * silently invalidate them (an unknown value just falls back to the first
 * option).
 */
const DEFAULT_ZONE_KEY = "5-Zone2"; // Malleshwaram, West — busiest zone board
const DEFAULT_WARD = { corporationId: "4", wardId: "13" }; // Marenahalli South

type TabKey = "overall" | "zone" | "ward";

const TABS: { key: TabKey; label: string }[] = [
  { key: "overall", label: "Overall" },
  { key: "zone", label: "Zone" },
  { key: "ward", label: "Ward" },
];

export function LeaderboardView() {
  const { user, profile } = useAuth();
  const [tab, setTab] = useState<TabKey>("overall");
  // The visitor's explicit pick, or "" for "not chosen yet" — resolved to a
  // sensible default below so the Zone / Ward tabs never open empty.
  const [zoneChoice, setZoneChoice] = useState("");
  const [wardChoice, setWardChoice] = useState("");
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [wards, setWards] = useState<WardOption[]>([]);
  const [myPoints, setMyPoints] = useState<MyPoints | null>(null);
  const [result, setResult] = useState<{
    key: string;
    board?: LeaderboardPage;
    error?: string;
  } | null>(null);

  const zones = useMemo(() => zonesFrom(wards), [wards]);

  useEffect(() => {
    const c = new AbortController();
    fetchWardOptions(c.signal)
      .then(setWards)
      .catch(() => {});
    return () => c.abort();
  }, []);

  // Resolve each picker to the visitor's choice, else a default drawn from the
  // loaded options (empty only until the ward list arrives). Derived, not an
  // effect: the Zone / Ward tabs then render a populated board on first paint.
  const zoneKey =
    zoneChoice ||
    (zones.some((z) => z.zoneKey === DEFAULT_ZONE_KEY)
      ? DEFAULT_ZONE_KEY
      : zones[0]?.zoneKey ?? "");
  const wardId =
    wardChoice ||
    wards.find(
      (w) =>
        w.corporationId === DEFAULT_WARD.corporationId &&
        w.wardId === DEFAULT_WARD.wardId,
    )?.id ||
    wards[0]?.id ||
    "";

  useEffect(() => {
    if (!user) return;
    const c = new AbortController();
    getMyPoints(c.signal)
      .then(setMyPoints)
      .catch(() => setMyPoints(null));
    return () => c.abort();
  }, [user]);

  const scope: Scope | null = useMemo(() => {
    if (tab === "overall") return { kind: "overall" };
    if (tab === "zone") return zoneKey ? { kind: "zone", zoneKey } : null;
    return wardId ? { kind: "ward", wardId } : null;
  }, [tab, zoneKey, wardId]);

  const size = expanded ? TOP_N : PAGE_SIZE;
  const effectivePage = expanded ? 0 : page;

  const scopeKey = useMemo(
    () => (scope ? `${JSON.stringify(scope)}#${effectivePage}#${size}` : null),
    [scope, effectivePage, size],
  );

  useEffect(() => {
    if (!scope || scopeKey === null) return;
    const c = new AbortController();
    fetchLeaderboard(scope, effectivePage, size, c.signal)
      .then((next) => setResult({ key: scopeKey, board: next }))
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setResult({
          key: scopeKey,
          error: "Standings couldn't be loaded. Try again in a moment.",
        });
      });
    return () => c.abort();
  }, [scope, effectivePage, size, scopeKey]);

  const current = scopeKey !== null && result?.key === scopeKey ? result : null;
  const board = current?.board ?? null;
  const error = current?.error ?? null;
  const loading = scopeKey !== null && current === null;

  const myEntry = useMemo(
    () =>
      profile && board
        ? board.entries.find((e) => e.userId === profile.id) ?? null
        : null,
    [profile, board],
  );

  const switchTab = useCallback((next: TabKey) => {
    setTab(next);
    setPage(0);
  }, []);

  // Previous/Next/Top-100 render at the *bottom* of a long list, so changing
  // page leaves the viewport on the old page's tail. Pull it back up to the
  // board controls so the next ranks are read from the first row down.
  const resultsTopRef = useRef<HTMLDivElement | null>(null);
  const jumpToResults = useCallback(() => {
    resultsTopRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);

  return (
    <div className="space-y-6">
      {profile && myPoints && (
        <StandingCard
          name={profile.name}
          points={myPoints.totalPoints}
          tier={myPoints.tier}
          rank={myEntry?.rank ?? null}
          expanded={expanded}
        />
      )}

      <div
        ref={resultsTopRef}
        role="tablist"
        aria-label="Leaderboard scope"
        className="scroll-mt-24 flex gap-1 rounded-xl border border-border bg-surface-muted/60 p-1"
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
              "min-h-11 flex-1 rounded-lg px-3 text-sm font-semibold transition-all duration-200",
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
            setZoneChoice(v);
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
            setWardChoice(v);
            setPage(0);
          }}
          placeholder="Select a ward…"
          testId="ward-select"
        >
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
            description="This board fills up as people file reports and clean up issues."
          />
        </Card>
      )}

      {scope && !loading && board && board.entries.length > 0 && (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted">
              {expanded
                ? `Top ${Math.min(TOP_N, board.totalEntries)} of ${board.totalEntries.toLocaleString("en-IN")} citizens`
                : `${board.totalEntries.toLocaleString("en-IN")} citizens`}
            </p>
            <Button
              type="button"
              variant={expanded ? "primary" : "secondary"}
              size="sm"
              onClick={() => {
                setExpanded((v) => !v);
                setPage(0);
                jumpToResults();
              }}
            >
              <TrophyIcon className="size-4" />
              {expanded ? "Show pages" : "Top 100"}
            </Button>
          </div>

          <Board board={board} currentUserId={profile?.id ?? null} />

          {!expanded && (board.page > 0 || board.hasMore) && (
            <div className="flex items-center justify-between gap-3">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={board.page === 0}
                onClick={() => {
                  setPage((p) => Math.max(0, p - 1));
                  jumpToResults();
                }}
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
                onClick={() => {
                  setPage((p) => p + 1);
                  jumpToResults();
                }}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}

      <Card className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">How points work</h2>
          <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
            +10 per report
          </span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Filing a report earns 10 points. Cleanup points land only after admin
          review accepts the proof.
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TIER_THRESHOLDS.map(({ tier, from, to }) => (
            <div
              key={tier}
              className="rounded-xl border border-border bg-surface-muted/50 p-3"
            >
              <dt>
                <TierChip tier={tier} />
              </dt>
              <dd className="mt-2 font-mono text-xs text-muted">
                {to === null ? `${from}+` : `${from}–${to}`}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}

/* ---------------- Standing card ---------------- */

function StandingCard({
  name,
  points,
  tier,
  rank,
  expanded,
}: {
  name: string;
  points: number;
  tier: Tier;
  rank: number | null;
  expanded: boolean;
}) {
  const progress = tierProgress(points, tier);
  const style = TIER_STYLES[tier];

  return (
    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary via-primary-deep to-secondary p-5 text-white shadow-[var(--shadow-lift)] sm:p-6">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-12 size-48 rounded-full bg-white/20 blur-2xl"
      />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-white/15 text-2xl ring-1 ring-inset ring-white/30 backdrop-blur">
            {style.glyph}
          </span>
          <div className="min-w-0">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-white/75">
              Your standing
            </p>
            <h2 className="mt-0.5 truncate text-xl font-bold tracking-tight sm:text-2xl">
              {name}
            </h2>
            <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ring-white/25">
              <span aria-hidden>{style.glyph}</span>
              {style.label}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-5 sm:flex-col sm:items-end sm:gap-1">
          <div className="sm:text-right">
            <p className="font-mono text-3xl font-bold leading-none tabular-nums sm:text-4xl">
              {points.toLocaleString("en-IN")}
            </p>
            <p className="text-xs font-medium text-white/75">points</p>
          </div>
          <div className="sm:text-right">
            <p className="font-mono text-2xl font-bold leading-none tabular-nums">
              {rank != null ? `#${rank}` : expanded ? "100+" : "—"}
            </p>
            <p className="text-xs font-medium text-white/75">rank</p>
          </div>
        </div>
      </div>

      <div className="relative mt-5">
        <div className="mb-2 flex items-center justify-between gap-3 text-xs text-white/85">
          <span className="font-medium">{progress.label}</span>
          <span className="font-mono">{Math.round(progress.percent)}%</span>
        </div>
        <div
          className="h-2.5 overflow-hidden rounded-full bg-white/25"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress.percent)}
          aria-label="Tier progress"
        >
          <div
            className="h-full rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.6)]"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
      </div>

      {rank == null && !expanded && (
        <p className="relative mt-3 text-xs text-white/80">
          Tap “Top 100” below to find your position on the board.
        </p>
      )}
    </div>
  );
}

/* ---------------- Board (podium + rows) ---------------- */

function Board({
  board,
  currentUserId,
}: {
  board: LeaderboardPage;
  currentUserId: string | null;
}) {
  const showPodium = board.page === 0;
  const podium = showPodium ? board.entries.slice(0, 3) : [];
  const rows = showPodium ? board.entries.slice(3) : board.entries;
  // Classic podium order: 2nd, 1st, 3rd (1st in the middle).
  const arranged = [podium[1], podium[0], podium[2]].filter(
    Boolean,
  ) as LeaderboardEntry[];

  return (
    <div className="space-y-4">
      {arranged.length > 0 && (
        <div className="grid grid-cols-3 items-end gap-2.5 sm:gap-3">
          {arranged.map((entry) => (
            <PodiumCard
              key={entry.userId}
              entry={entry}
              current={entry.userId === currentUserId}
            />
          ))}
        </div>
      )}

      {rows.length > 0 && (
        <Card className="overflow-hidden">
          <ol data-testid="leaderboard-list" className="divide-y divide-border">
            {rows.map((entry) => (
              <Row
                key={entry.userId}
                entry={entry}
                current={entry.userId === currentUserId}
              />
            ))}
          </ol>
        </Card>
      )}
    </div>
  );
}

function PodiumCard({
  entry,
  current,
}: {
  entry: LeaderboardEntry;
  current: boolean;
}) {
  const first = entry.rank === 1;
  return (
    <div
      className={cx(
        "relative mt-3 rounded-2xl border p-3 pt-6 text-center shadow-[var(--shadow-card)]",
        first
          ? "bg-gradient-to-b from-gold/20 to-surface border-gold/50 sm:-translate-y-2"
          : entry.rank === 2
            ? "bg-gradient-to-b from-silver/15 to-surface border-silver/40"
            : "bg-gradient-to-b from-bronze/15 to-surface border-bronze/40",
        current && "ring-2 ring-primary/45",
      )}
    >
      <span
        className={cx(
          "absolute -top-3.5 left-1/2 flex size-8 -translate-x-1/2 items-center justify-center rounded-full text-sm font-bold shadow-[var(--shadow-card)]",
          medalBadge(entry.rank),
        )}
        aria-label={`Rank ${entry.rank}`}
      >
        {entry.rank}
      </span>
      <AvatarInitials
        name={entry.name}
        className={cx("mx-auto size-12", first && "sm:size-14")}
      />
      <p className="mt-2 truncate text-xs font-semibold sm:text-sm">
        {entry.name}
      </p>
      <div className="mt-1.5 flex justify-center">
        <TierChip tier={entry.tier} />
      </div>
      <p className="mt-2 font-mono text-base font-bold tabular-nums sm:text-lg">
        {entry.points.toLocaleString("en-IN")}
      </p>
      <p className="text-[0.65rem] text-muted">points</p>
    </div>
  );
}

function Row({ entry, current }: { entry: LeaderboardEntry; current: boolean }) {
  return (
    <li
      className={cx(
        "flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5",
        current && "bg-primary-soft/70 ring-1 ring-inset ring-primary/25",
      )}
    >
      <span
        className={cx(
          "w-6 shrink-0 text-center font-mono text-sm font-bold tabular-nums",
          entry.rank <= 3 ? "text-primary" : "text-muted",
        )}
        aria-label={`Rank ${entry.rank}`}
      >
        {entry.rank}
      </span>
      <AvatarInitials name={entry.name} className="size-10" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold sm:text-[0.95rem]">
          {entry.name}
          {current && (
            <span className="ml-2 rounded-full bg-primary px-1.5 py-0.5 text-[0.6rem] font-bold text-primary-contrast align-middle">
              YOU
            </span>
          )}
        </p>
        <div className="mt-1">
          <TierChip tier={entry.tier} />
        </div>
      </div>
      <span className="shrink-0 text-right">
        <span className="block font-mono text-sm font-bold tabular-nums sm:text-base">
          {entry.points.toLocaleString("en-IN")}
        </span>
        <span className="text-xs text-muted">points</span>
      </span>
    </li>
  );
}

/* ---------------- Bits ---------------- */

function TierChip({ tier }: { tier: Tier }) {
  const style = TIER_STYLES[tier];
  return (
    <span
      className={cx(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset",
        style.className,
      )}
    >
      <span aria-hidden>{style.glyph}</span>
      {style.label}
    </span>
  );
}

function AvatarInitials({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "flex shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary ring-1 ring-inset ring-primary/25",
        className,
      )}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

function medalBadge(rank: number) {
  if (rank === 1) return "bg-gold text-black/80";
  if (rank === 2) return "bg-silver text-black/80";
  if (rank === 3) return "bg-bronze text-white";
  return "bg-surface-muted text-muted";
}

function tierProgress(points: number, tier: Tier) {
  const threshold = TIER_THRESHOLDS.find((item) => item.tier === tier);
  if (!threshold || threshold.to === null) {
    return { percent: 100, label: "Top tier reached 👑" };
  }
  const next = TIER_THRESHOLDS.find((item) => item.from === threshold.to! + 1);
  const span = threshold.to + 1 - threshold.from;
  const earned = Math.max(0, points - threshold.from);
  const percent = Math.min(100, (earned / span) * 100);
  const remaining = Math.max(0, threshold.to + 1 - points);
  return {
    percent,
    label: next
      ? `${remaining.toLocaleString("en-IN")} pts to ${TIER_STYLES[next.tier].label}`
      : "Top tier reached",
  };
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
