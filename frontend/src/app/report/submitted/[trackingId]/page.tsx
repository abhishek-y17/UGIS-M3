import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { BackButton } from "@/components/BackButton";
import { RewardCard } from "@/components/RewardCard";
import { TrackingCode } from "@/components/TrackingCode";
import { AlertIcon, CheckIcon } from "@/components/icons";
import { ButtonLink, Card } from "@/components/ui-styles";
import { ApiError, getComplaint } from "@/lib/api";
import { isPlausibleTrackingId, normaliseTrackingId } from "@/lib/format";

type PageProps = {
  params: Promise<{ trackingId: string }>;
  searchParams: Promise<{ photo?: string }>;
};

/**
 * Deliberately no `loading.tsx` in this segment.
 *
 * A `loading.tsx` would make report links paint instantly — the router
 * prefetches it, so the navigation commits before the lookup finishes. It also
 * silently breaks the status code: the fallback starts streaming, which
 * commits a 200, and the `notFound()` below can then only swap the UI. A
 * missing report would answer 200 with not-found markup, which is the exact
 * bug the note on `loadReport` describes.
 *
 * Measured both ways: with the skeleton, a nonexistent code returned 200;
 * without it, 404 — and the click still costs ~0.3-0.6s rather than the ~1.5s
 * it did before, because the cleanup read now runs in parallel behind its own
 * boundary and the report read is cached. Correct status, nearly all of the
 * speed. Re-adding `loading.tsx` here trades the first away for the rest.
 */
/** Deduped across metadata and body; see the note in track/[trackingId]. */
const loadReport = cache(async (trackingId: string) => {
  try {
    return await getComplaint(trackingId);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
});

/**
 * This URL is guessable, so the report's existence is confirmed before
 * anyone is congratulated for submitting one.
 */
async function resolve(params: PageProps["params"]) {
  const { trackingId: raw } = await params;
  const trackingId = normaliseTrackingId(decodeURIComponent(raw));
  if (!isPlausibleTrackingId(trackingId)) notFound();
  const report = await loadReport(trackingId);
  if (report === null) notFound();
  return report;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  await resolve(params);
  return { title: "Report submitted", robots: { index: false } };
}

export default async function SubmittedPage({
  params,
  searchParams,
}: PageProps) {
  const { trackingId } = await resolve(params);
  const { photo } = await searchParams;

  return (
    <div className="container-page flex max-w-lg flex-1 flex-col justify-center gap-4 py-10 sm:py-14">
      <div>
        <BackButton fallback="/report" />
      </div>

      <Card className="animate-pop overflow-hidden">
        <div className="flex flex-col items-center px-5 py-7 text-center sm:px-6 sm:py-8">
          <span className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-resolved/12 text-resolved">
            <CheckIcon className="size-7" />
          </span>

          <h1 className="text-2xl font-semibold tracking-tight">
            Report submitted
          </h1>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
            Save this code. It is the reference for every update on this report.
          </p>

          <div className="my-6 w-full rounded-2xl border border-dashed border-border bg-surface-muted/60 py-5">
            <TrackingCode trackingId={trackingId} />
          </div>

          {photo === "failed" && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-reported/30 bg-reported/10 p-3 text-left">
              <span className="mt-0.5 shrink-0 text-reported">
                <AlertIcon className="size-4" />
              </span>
              <p className="text-xs leading-relaxed">
                Your report was saved, but the photo did not upload. You can
                still add one from the report page.
              </p>
            </div>
          )}

          <div className="flex w-full flex-col gap-2.5 sm:flex-row">
            <ButtonLink
              href={`/track/${trackingId}`}
              className="flex-1"
              size="lg"
            >
              Track this report
            </ButtonLink>
            <ButtonLink
              href="/report"
              variant="secondary"
              size="lg"
              className="flex-1"
            >
              Report another
            </ButtonLink>
          </div>
        </div>
      </Card>

      <RewardCard />
    </div>
  );
}
