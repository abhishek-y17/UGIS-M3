import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { BackButton } from "@/components/BackButton";
import { ArrowRightIcon, CrosshairIcon } from "@/components/icons";
import { ButtonLink, Card, EmptyState, Skeleton } from "@/components/ui-styles";
import { ApiError, getHotspots, type Hotspot, type IssueType } from "@/lib/api";
import { formatDateTime, ISSUE_LABELS } from "@/lib/format";
import { ISSUE_ICON_PATHS, ISSUE_STYLES } from "@/lib/issueStyle";

export const metadata: Metadata = {
  title: "Outcomes",
  description:
    "Hotspot recommendations from clustered civic reports across Bengaluru.",
};

const RECOMMENDATIONS: Record<IssueType, string> = {
  GARBAGE: "Recommend a community bin / higher collection frequency here",
  POTHOLE: "Recommend road resurfacing",
  SEWAGE: "Recommend sewage-line inspection",
  DRAINAGE: "Recommend drainage inspection",
  FOOTPATH: "Recommend footpath repair",
  OTHER: "Recommend site inspection",
};

const AREAS = [
  { name: "Indiranagar", lat: 12.9784, lng: 77.6408 },
  { name: "Koramangala", lat: 12.9352, lng: 77.6245 },
  { name: "Whitefield", lat: 12.9698, lng: 77.7499 },
  { name: "Jayanagar", lat: 12.9299, lng: 77.5833 },
  { name: "HSR Layout", lat: 12.9121, lng: 77.6387 },
  { name: "Hebbal", lat: 13.0358, lng: 77.5946 },
  { name: "Malleshwaram", lat: 13.0035, lng: 77.5712 },
  { name: "Electronic City", lat: 12.8452, lng: 77.6701 },
  { name: "Rajajinagar", lat: 12.9915, lng: 77.5560 },
  { name: "Banashankari", lat: 12.9250, lng: 77.5560 },
  { name: "BTM Layout", lat: 12.9166, lng: 77.6101 },
  { name: "Marathahalli", lat: 12.9569, lng: 77.6974 },
  { name: "Yelahanka", lat: 13.1007, lng: 77.5963 },
  { name: "Kengeri", lat: 12.9081, lng: 77.4850 },
  { name: "Basavanagudi", lat: 12.9437, lng: 77.5738 },
  { name: "Yeshwanthpur", lat: 13.0250, lng: 77.5409 },
];

type Failure = "offline" | "error";

export default function OutcomesPage() {
  return (
    <div className="container-page max-w-5xl flex-1 py-6 sm:py-10 lg:py-14">
      <BackButton fallback="/" />
      <header className="animate-rise">
        <p className="inline-flex items-center gap-2 rounded-full border border-secondary/30 bg-secondary-soft px-3 py-1 text-xs font-medium text-secondary sm:text-[0.8rem]">
          <span className="size-1.5 rounded-full bg-secondary" aria-hidden />
          Outcomes
        </p>
        <h1 className="mt-4 text-balance text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
          From reports to outcomes
        </h1>
        <p className="mt-3 max-w-3xl text-pretty leading-relaxed text-muted sm:text-lg">
          Where issues cluster, we recommend infrastructure - a bigger community
          bin at the spot people actually use beats a sign telling them to stop.
        </p>
      </header>

      {/*
        Everything below the header comes from the hotspot query, so it all
        sits behind one boundary — the page's headline and framing text are
        what land in the static shell and make the click feel immediate.
      */}
      <Suspense fallback={<HotspotResultsFallback />}>
        <HotspotResults />
      </Suspense>
    </div>
  );
}

async function HotspotResults() {
  let hotspots: Hotspot[] = [];
  let failure: Failure | null = null;

  try {
    hotspots = await getHotspots();
  } catch (err) {
    failure = err instanceof ApiError && err.isNetworkError ? "offline" : "error";
  }

  const ranked = [...hotspots].sort((a, b) => b.reportCount - a.reportCount);
  const totalReports = ranked.reduce((sum, hotspot) => sum + hotspot.reportCount, 0);

  return (
    <>
      <section
        className="animate-rise mt-6 grid gap-3 sm:mt-8 sm:grid-cols-2 sm:gap-4"
        style={{ animationDelay: "0.04s" }}
        aria-label="Hotspot summary"
      >
        <SummaryCard label="Hotspots" value={ranked.length} />
        <SummaryCard label="Clustered reports" value={totalReports} />
      </section>

      <section
        className="animate-rise mt-7 sm:mt-9"
        style={{ animationDelay: "0.08s" }}
      >
        {failure !== null ? (
          <EmptyState
            icon={<CrosshairIcon />}
            title={failure === "offline" ? "Can't reach the server" : "Couldn't load hotspots"}
            description={
              failure === "offline"
                ? "The API doesn't seem to be running. Recommendations will appear here once it's back."
                : "Something went wrong loading hotspot recommendations. Try refreshing the page."
            }
            action={
              <ButtonLink href="/map" variant="secondary">
                View map
              </ButtonLink>
            }
          />
        ) : ranked.length === 0 ? (
          <EmptyState
            icon={<CrosshairIcon />}
            title="No hotspots yet"
            description="Recommendations will appear once enough nearby reports point to the same place."
            action={
              <ButtonLink href="/map" variant="secondary">
                View map
              </ButtonLink>
            }
          />
        ) : (
          <div className="grid gap-3 sm:gap-4">
            {ranked.map((hotspot, index) => (
              <RecommendationCard
                key={`${hotspot.lat}:${hotspot.lng}:${hotspot.latestAt}`}
                hotspot={hotspot}
                rank={index + 1}
              />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

/** Same two-card + list geometry as the resolved state, so nothing jumps. */
function HotspotResultsFallback() {
  return (
    <>
      <section
        className="mt-6 grid gap-3 sm:mt-8 sm:grid-cols-2 sm:gap-4"
        aria-label="Hotspot summary"
      >
        {Array.from({ length: 2 }, (_, i) => (
          <Skeleton key={i} className="h-[7.5rem] rounded-2xl" />
        ))}
      </section>
      <section className="mt-7 grid gap-3 sm:mt-9 sm:gap-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-52 rounded-2xl sm:h-44" />
        ))}
      </section>
    </>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <Card className="border-secondary/25 bg-secondary-soft/50 p-5 sm:p-6">
      <p className="text-sm font-medium text-secondary">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
        {value.toLocaleString("en-IN")}
      </p>
    </Card>
  );
}

function RecommendationCard({
  hotspot,
  rank,
}: {
  hotspot: Hotspot;
  rank: number;
}) {
  const latest = formatDateTime(hotspot.latestAt);
  const location = nearestAreaLabel(hotspot);
  const mapHref = `/map?lat=${hotspot.lat.toFixed(6)}&lng=${hotspot.lng.toFixed(6)}&z=16`;

  return (
    <Card className="p-4 sm:p-5 lg:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary-soft text-secondary">
              {rank}
            </span>
            <IssueLabel issueType={hotspot.dominantIssue} />
          </div>

          <p className="mt-3 text-sm font-medium text-secondary">
            Near {location}
          </p>

          <p className="mt-4 text-lg font-semibold tracking-tight sm:text-xl">
            {RECOMMENDATIONS[hotspot.dominantIssue]}
          </p>

          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Location" value={location} />
            <Metric label="Reports" value={hotspot.reportCount.toLocaleString("en-IN")} />
            <Metric label="Open" value={hotspot.openCount.toLocaleString("en-IN")} />
            <Metric
              label="Latest activity"
              value={latest || "Unknown"}
            />
          </dl>
        </div>

        <div className="flex shrink-0 sm:pt-1">
          <Link
            href={mapHref}
            className="inline-flex items-center gap-2 rounded-xl border border-secondary/30 bg-secondary-soft px-3.5 py-2 text-sm font-medium text-secondary transition-colors hover:border-secondary/50 hover:bg-secondary-soft/80"
          >
            View on map
            <ArrowRightIcon className="size-4" />
          </Link>
        </div>
      </div>

      <p className="mt-4 border-t border-border pt-3 text-xs text-muted">
        Within {Math.round(hotspot.radiusMeters).toLocaleString("en-IN")} m near{" "}
        {hotspot.lat.toFixed(4)}, {hotspot.lng.toFixed(4)}
      </p>
    </Card>
  );
}

function nearestAreaLabel({ lat, lng }: Pick<Hotspot, "lat" | "lng">) {
  let best: { name: string; metres: number } | null = null;
  for (const area of AREAS) {
    const metres = distanceMetres(lat, lng, area.lat, area.lng);
    if (best === null || metres < best.metres) best = { name: area.name, metres };
  }

  if (best && best.metres <= 3_500) return best.name;
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

function distanceMetres(latA: number, lngA: number, latB: number, lngB: number) {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(latB - latA);
  const dLng = toRad(lngB - lngA);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(latA)) * Math.cos(toRad(latB)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function IssueLabel({ issueType }: { issueType: IssueType }) {
  const style = ISSUE_STYLES[issueType];

  return (
    <span className="inline-flex min-w-0 items-center gap-2 rounded-full bg-surface-muted px-3 py-1.5 text-sm font-medium">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke={style.color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-4 shrink-0"
        aria-hidden
        dangerouslySetInnerHTML={{
          __html: ISSUE_ICON_PATHS[style.icon] ?? ISSUE_ICON_PATHS.other,
        }}
      />
      <span className="truncate">{ISSUE_LABELS[issueType]}</span>
    </span>
  );
}

function Metric({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div
      className={
        className
          ? `rounded-xl bg-surface-muted px-3 py-2.5 ${className}`
          : "rounded-xl bg-surface-muted px-3 py-2.5"
      }
    >
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className="mt-1 font-semibold">{value}</dd>
    </div>
  );
}
