import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { BackButton } from "@/components/BackButton";
import { CleanupCard } from "@/components/CleanupCard";
import { StatusTimeline } from "@/components/StatusTimeline";
import { PinIcon } from "@/components/icons";
import { Card, StatusPill } from "@/components/ui";
import { ApiError, getCleanup, getComplaint, photoUrl } from "@/lib/api";
import {
  ISSUE_LABELS,
  formatCoords,
  formatDateTime,
  isPlausibleTrackingId,
  normaliseTrackingId,
} from "@/lib/format";

type PageProps = { params: Promise<{ trackingId: string }> };

/**
 * `cache` dedupes this across `generateMetadata` and the page body, so the
 * lookup happens once per request despite being awaited twice.
 *
 * Resolving it during metadata matters: once Next starts streaming the
 * response the status code is committed, and a later `notFound()` could only
 * swap the UI — leaving a 200 on a missing report. Failing here keeps the
 * status honest.
 */
const loadReport = cache(async (trackingId: string) => {
  try {
    return await getComplaint(trackingId);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    // Anything else (API down, 500) propagates to error.tsx rather than
    // masquerading as "not found".
    throw err;
  }
});

async function resolve(params: PageProps["params"]) {
  const { trackingId: raw } = await params;
  const trackingId = normaliseTrackingId(decodeURIComponent(raw));
  // Reject malformed codes before hitting the API.
  if (!isPlausibleTrackingId(trackingId)) notFound();
  const report = await loadReport(trackingId);
  if (report === null) notFound();
  return report;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const report = await resolve(params);
  return {
    title: `Report ${report.trackingId}`,
    robots: { index: false },
  };
}

export default async function TrackDetailPage({ params }: PageProps) {
  const report = await resolve(params);
  const cleanup = await getCleanup(report.trackingId);

  return (
    <div className="container-page max-w-3xl py-6 sm:py-10 lg:py-14">
      <div className="mb-5 flex items-center justify-between gap-3">
        <BackButton fallback="/track" />
        <Link
          href="/track"
          className="rounded-lg px-2 py-1.5 text-sm text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
        >
          Track another
        </Link>
      </div>

      <header className="animate-rise flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-2xl font-semibold tracking-wider sm:text-3xl lg:text-4xl">
            {report.trackingId}
          </p>
          <p className="mt-1 text-sm text-muted">
            Reported {formatDateTime(report.createdAt)}
          </p>
        </div>
        <StatusPill status={report.status} />
      </header>

      <div className="stagger mt-7 space-y-4 sm:mt-8 sm:space-y-5">
        {report.photoUrls.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {report.photoUrls.map((url) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={url}
                src={photoUrl(url)}
                alt="Photo submitted with this report"
                className="w-full rounded-2xl border border-border bg-surface-muted object-cover"
              />
            ))}
          </div>
        )}

        <Card className="p-5">
          <h2 className="text-sm font-medium text-muted">Issue</h2>
          <p className="mt-2 inline-flex rounded-lg bg-surface-muted px-2.5 py-1 text-sm font-medium">
            {ISSUE_LABELS[report.issueType]}
          </p>
          <p className="mt-3.5 leading-relaxed">{report.description}</p>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-medium text-muted">Location</h2>
          <div className="mt-2.5 flex items-start gap-2.5">
            <span className="mt-0.5 shrink-0 text-primary">
              <PinIcon className="size-4" />
            </span>
            <div>
              {report.addressText && (
                <p className="text-sm">{report.addressText}</p>
              )}
              {report.wardLabel && (
                <p className="mt-0.5 text-sm text-muted">{report.wardLabel}</p>
              )}
              <p className="mt-0.5 font-mono text-xs text-muted">
                {formatCoords(report.latitude, report.longitude)}
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-5 text-sm font-medium text-muted">Progress</h2>
          <StatusTimeline
            status={report.status}
            createdAt={report.createdAt}
            updatedAt={report.updatedAt}
          />
        </Card>

        <CleanupCard
          trackingId={report.trackingId}
          complaintStatus={report.status}
          initial={cleanup}
        />
      </div>
    </div>
  );
}
