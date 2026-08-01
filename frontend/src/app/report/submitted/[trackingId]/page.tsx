import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { TrackingCode } from "@/components/TrackingCode";
import { AlertIcon, CheckIcon } from "@/components/icons";
import { ButtonLink, Card } from "@/components/ui";
import { ApiError, getComplaint } from "@/lib/api";
import { isPlausibleTrackingId, normaliseTrackingId } from "@/lib/format";

type PageProps = {
  params: Promise<{ trackingId: string }>;
  searchParams: Promise<{ photo?: string }>;
};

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
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-14">
      <Card className="animate-pop overflow-hidden">
        <div className="flex flex-col items-center px-6 py-10 text-center">
          <span className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-resolved/12 text-resolved">
            <CheckIcon className="size-7" />
          </span>

          <h1 className="text-2xl font-semibold tracking-tight">
            Report submitted
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Save this code — it&rsquo;s how you check progress.
          </p>

          <div className="my-7 w-full rounded-2xl border border-dashed border-border bg-surface-muted/60 py-6">
            <TrackingCode trackingId={trackingId} />
          </div>

          {photo === "failed" && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-reported/30 bg-reported/10 p-3 text-left">
              <span className="mt-0.5 shrink-0 text-reported">
                <AlertIcon className="size-4" />
              </span>
              <p className="text-xs leading-relaxed">
                Your report was saved, but the photo didn&rsquo;t upload. You can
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
    </div>
  );
}
