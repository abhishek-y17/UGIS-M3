import type { Metadata } from "next";
import { Suspense } from "react";

import { BackButton } from "@/components/BackButton";
import { TrackLookup } from "@/components/TrackLookup";
import { ButtonLink, Card, Reveal, Skeleton } from "@/components/ui";
import {
  ApiError,
  getComplaintStats,
  type ComplaintIssueStats,
  type ComplaintStats,
} from "@/lib/api";
import { ISSUE_LABELS } from "@/lib/format";

export const metadata: Metadata = {
  title: "Track a report",
  description: "Enter your UGIS-M3 tracking code to see the status of your report.",
};

export default function TrackPage() {
  return (
    <div className="container-page flex max-w-5xl flex-1 flex-col py-6 sm:py-10 lg:justify-center lg:py-16">
      <BackButton fallback="/" />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start">
        <section>
          <Reveal className="mt-4">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Track a report
            </h1>
            <p className="mt-2 leading-relaxed text-muted sm:text-lg">
              Enter the code you were given when you submitted.
            </p>
          </Reveal>

          <Reveal className="mt-6 sm:mt-7">
            <Card className="p-5 sm:p-6">
              <TrackLookup autoFocus />
            </Card>
          </Reveal>

          <Reveal>
            <p className="mt-7 text-center text-sm text-muted sm:mt-8">
              Don&rsquo;t have a code yet?{" "}
              <ButtonLink href="/report" variant="ghost" size="sm" className="px-1.5">
                Report an issue
              </ButtonLink>
            </p>
          </Reveal>
        </section>

        {/*
          The counts are the only thing here that needs the API, and they are
          not why anyone opens this page — the lookup form is. Behind its own
          boundary, so the form is in the static shell and usable the instant
          the route commits.
        */}
        <Suspense fallback={<IssueStatsPanel stats={null} failure="loading" />}>
          <IssueStatsData />
        </Suspense>
      </div>
    </div>
  );
}

async function IssueStatsData() {
  let stats: ComplaintStats | null = null;
  let failure: "offline" | "error" | null = null;

  try {
    stats = await getComplaintStats();
  } catch (err) {
    failure = err instanceof ApiError && err.isNetworkError ? "offline" : "error";
  }

  return <IssueStatsPanel stats={stats} failure={failure} />;
}

function IssueStatsPanel({
  stats,
  failure,
}: {
  stats: ComplaintStats | null;
  /** `"loading"` is the Suspense fallback — distinct from an actual failure. */
  failure: "offline" | "error" | "loading" | null;
}) {
  if (failure === "loading") {
    return (
      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-semibold tracking-tight">Issue counts</h2>
        <div className="mt-5 grid grid-cols-3 gap-2.5">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-[4.6rem] rounded-xl" />
          ))}
        </div>
        <div className="mt-5 space-y-3.5">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      </Card>
    );
  }

  if (!stats) {
    return (
      <Reveal>
        <Card className="p-5 sm:p-6">
          <h2 className="text-lg font-semibold tracking-tight">Issue counts</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {failure === "offline"
              ? "The API is not reachable right now. Live totals will appear here once it is running."
              : "Live totals could not be loaded. Try refreshing in a moment."}
          </p>
        </Card>
      </Reveal>
    );
  }

  const active = stats.reported + stats.inProgress;

  return (
    <Reveal>
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Issue counts</h2>
            <p className="mt-1 text-sm text-muted">
              Live totals from every report in UGIS-M3.
            </p>
          </div>
          <div className="text-right">
            <p className="text-3xl font-semibold tracking-tight">{formatCount(stats.total)}</p>
            <p className="text-xs text-muted">total reports</p>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-3 gap-2.5">
          <StatBlock label="Open" value={active} tone="text-reported" />
          <StatBlock label="Processing" value={stats.inProgress} tone="text-in-progress" />
          <StatBlock label="Resolved" value={stats.resolved} tone="text-resolved" />
        </dl>

        <div className="mt-5 divide-y divide-border">
          {stats.byIssue.length === 0 ? (
            <p className="py-6 text-sm text-muted">No reports have been submitted yet.</p>
          ) : (
            stats.byIssue.map((issue) => <IssueStatsRow key={issue.issueType} issue={issue} />)
          )}
        </div>
      </Card>
    </Reveal>
  );
}

function StatBlock({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-muted px-3 py-2.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`mt-1 text-xl font-semibold tracking-tight ${tone}`}>{formatCount(value)}</dd>
    </div>
  );
}

function IssueStatsRow({ issue }: { issue: ComplaintIssueStats }) {
  return (
    <div className="py-3.5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-medium">{ISSUE_LABELS[issue.issueType]}</p>
          <p className="mt-0.5 text-xs text-muted">
            {formatCount(issue.reported)} reported · {formatCount(issue.inProgress)} processing ·{" "}
            {formatCount(issue.resolved)} resolved
          </p>
        </div>
        <div className="text-right">
          <p className="text-lg font-semibold tracking-tight">{formatCount(issue.active)}</p>
          <p className="text-xs text-muted">active</p>
        </div>
      </div>
    </div>
  );
}

function formatCount(value: number) {
  return new Intl.NumberFormat("en-IN").format(value);
}
