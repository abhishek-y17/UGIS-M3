"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { ApiError, getMyPoints, type MyPoints } from "@/lib/api";
import { ArrowRightIcon, TrophyIcon } from "./icons";
import { Card, Skeleton, cx } from "./ui-styles";

function LeaderboardLink() {
  return (
    <Link
      href="/leaderboard"
      className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3.5 text-sm font-medium text-primary transition-colors hover:text-primary-hover"
    >
      <span className="inline-flex items-center gap-1.5">
        <TrophyIcon className="size-4" />
        See where you stand on the leaderboard
      </span>
      <ArrowRightIcon className="size-4 shrink-0" />
    </Link>
  );
}

const REPORT_SUBMITTED_LABEL = "+10 points";
const TIER_BADGES: Record<MyPoints["tier"], { label: string; className: string }> = {
  ROOKIE: {
    label: "Rookie",
    className: "bg-surface-muted text-tier-rookie ring-border",
  },
  CONTRIBUTOR: {
    label: "Contributor",
    className: "bg-secondary-soft text-tier-contributor ring-secondary/20",
  },
  GUARDIAN: {
    label: "Guardian",
    className: "bg-resolved/12 text-tier-guardian ring-resolved/25",
  },
  CHAMPION: {
    label: "Champion",
    className: "bg-primary-soft text-tier-champion ring-primary/20",
  },
};

type RewardState =
  | { status: "loading" }
  | { status: "ready"; points: MyPoints }
  | { status: "unavailable" };

export function RewardCard() {
  const [state, setState] = useState<RewardState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    async function loadPoints() {
      try {
        const points = await getMyPoints(controller.signal);
        if (controller.signal.aborted) return;
        setState({ status: "ready", points });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiError && err.status === 401) {
          setState({ status: "unavailable" });
          return;
        }
        setState({ status: "unavailable" });
      }
    }

    loadPoints();
    return () => controller.abort();
  }, []);

  if (state.status === "loading") {
    return <RewardSkeleton />;
  }

  if (state.status === "unavailable") {
    return (
      <Card className="animate-pop p-4 sm:p-5">
        <p className="text-sm leading-relaxed text-muted">
          Your report was submitted successfully. Points will appear here when
          your account summary is available.
        </p>
        <LeaderboardLink />
      </Card>
    );
  }

  const tier = TIER_BADGES[state.points.tier];

  return (
    <Card className="animate-pop overflow-hidden">
      <section aria-label="Points earned" className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-resolved/12 text-resolved">
            <TrophyIcon className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Civic momentum added</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              This submission added to your standing and is now part of your
              public contribution record.
            </p>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <Metric label="Earned" value={REPORT_SUBMITTED_LABEL} />
          <Metric
            label="Total"
            value={`${state.points.totalPoints.toLocaleString("en-IN")} points`}
          />
          <div className="rounded-xl bg-surface px-3.5 py-3 ring-1 ring-border">
            <dt className="text-xs font-medium text-muted">Tier</dt>
            <dd
              className={cx(
                "mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
                tier.className,
              )}
            >
              {tier.label}
            </dd>
          </div>
        </dl>

        <LeaderboardLink />
      </section>
    </Card>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface px-3.5 py-3 ring-1 ring-border">
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className="mt-1 font-mono text-lg font-semibold tabular-nums">
        {value}
      </dd>
    </div>
  );
}

function RewardSkeleton() {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <Skeleton className="size-10 shrink-0 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-full" />
        </div>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
      </div>
    </Card>
  );
}
