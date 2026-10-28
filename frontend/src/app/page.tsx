import { Suspense } from "react";
import Link from "next/link";

import {
  RecentReports,
  RecentReportsFallback,
} from "@/components/RecentReports";
import { DemoLoginButton } from "@/components/auth/DemoLoginButton";
import { LandingActionScene } from "@/components/LandingActionScene";
import { ResolutionFlow } from "@/components/ResolutionFlow";
import { ScrollTopOnLoad } from "@/components/ScrollOnLoad";
import { TrackLookup } from "@/components/TrackLookup";
import {
  ArrowRightIcon,
  BroomIcon,
  CameraIcon,
  MapIcon,
  PinIcon,
  SearchIcon,
  ShieldIcon,
  TrophyIcon,
} from "@/components/icons";
import {
  ButtonLink,
  Card,
  CountUp,
  Reveal,
  RevealGroup,
  RevealItem,
  SectionHeading,
} from "@/components/ui";
import {
  getComplaintStats,
  getHotspots,
  type ComplaintStats,
  type Hotspot,
} from "@/lib/api";

const STEPS = [
  {
    icon: <CameraIcon />,
    title: "Photograph it",
    body: "Capture the pothole, garbage pile, or sewage overflow from your phone.",
  },
  {
    icon: <PinIcon />,
    title: "UGIS checks it",
    body: "Only real potholes, garbage and sewage get through. The category fills itself in and the report is pinned to its ward.",
  },
  {
    icon: <SearchIcon />,
    title: "Track the fix",
    body: "Follow the tracking code from Reported to In progress to Resolved.",
  },
];

const EXPLORE = [
  {
    icon: <BroomIcon />,
    title: "Community cleanups",
    description:
      "Accept open issues from the live map and submit proof for admin review.",
    href: "/map",
    cta: "Find issues",
  },
  {
    icon: <TrophyIcon />,
    title: "Leaderboard and points",
    description:
      "See citizen standings across Bengaluru, by zone, and by ward.",
    href: "/leaderboard",
    cta: "View standings",
  },
  {
    icon: <ShieldIcon />,
    title: "About the concept",
    description:
      "Read the thesis behind the report-to-resolution loop and why retention matters.",
    href: "/about",
    cta: "Read more",
  },
  {
    icon: <SearchIcon />,
    title: "FAQ",
    description:
      "How classification, points, synthetic data, and cleanup integrity work.",
    href: "/faq",
    cta: "Open FAQ",
  },
  {
    icon: <ArrowRightIcon />,
    title: "Roadmap",
    description:
      "What is live for the demo today and what comes next for city-scale action.",
    href: "/roadmap",
    cta: "See roadmap",
  },
];

export default function Home() {
  return (
    <div className="container-page">
      <ScrollTopOnLoad />
      <section className="relative isolate grid items-center gap-8 py-10 sm:py-14 lg:grid-cols-12 lg:gap-14 lg:pb-20 lg:pt-20 xl:pt-24">
        {/* A faint street grid behind the right column, fading out at the edges. */}
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-y-6 right-0 -z-10 hidden w-[55%] bg-[linear-gradient(90deg,color-mix(in_oklab,var(--border)_70%,transparent)_1px,transparent_1px),linear-gradient(0deg,color-mix(in_oklab,var(--border)_70%,transparent)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_70%_60%_at_60%_45%,black,transparent_75%)] lg:block"
        />
        <div className="stagger lg:col-span-7 xl:col-span-7">
          <p className="flex items-center gap-2 text-sm font-medium text-primary sm:text-base">
            <span className="h-px w-6 bg-primary" aria-hidden />
            Report. Route. Resolve.
          </p>

          <h1 className="mt-4 text-balance text-[2.5rem] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-6xl lg:text-7xl xl:text-[5.25rem]">
            Fix the street you walk down every day.
          </h1>

          <p className="mt-6 max-w-[34rem] text-pretty leading-relaxed text-muted sm:text-lg lg:text-xl">
            Photograph a pothole, a garbage dump or a sewage overflow. UGIS
            checks the photo, pins it to your ward, and lets you track the fix.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:mt-10 sm:flex-row sm:items-center">
            <ButtonLink
              href="/report"
              size="lg"
              className="shadow-[var(--shadow-lift)] sm:px-8"
            >
              <CameraIcon className="size-5" />
              Report an issue
            </ButtonLink>
            <ButtonLink href="/map" variant="secondary" size="lg">
              <MapIcon className="size-5" />
              See the map
            </ButtonLink>
          </div>

          <DemoLoginButton
            next="/profile"
            label="Explore as a demo citizen"
            variant="link"
            className="mt-5"
          />

          {/*
            The only part of the hero that needs the API. Behind its own
            boundary so the headline, both CTAs and the tracking-code lookup
            land in the static shell — a click on this page now paints
            immediately and the three counters fill in when they arrive.
          */}
          <Suspense fallback={<HeroStats stats={null} hotspots={null} />}>
            <HeroStatsData />
          </Suspense>
        </div>

        <div
          className="animate-rise lg:col-span-5"
          style={{ animationDelay: "0.16s" }}
        >
          <Card className="p-5 sm:p-6 lg:p-7">
            <h2 className="font-medium sm:text-lg">
              Already reported something?
            </h2>
            <p className="mb-4 mt-1 text-sm text-muted">
              Enter your tracking code to see where it stands.
            </p>
            <TrackLookup />
          </Card>
        </div>
      </section>

      <RevealGroup
        as="section"
        className="grid gap-8 border-t border-border pb-16 pt-8 sm:grid-cols-3 sm:gap-6 lg:gap-12 lg:pb-24 lg:pt-10"
      >
        {STEPS.map((step, index) => (
          <RevealItem key={step.title} className="group relative">
            <div className="flex items-center gap-3">
              <span className="font-mono text-sm tabular-nums text-primary">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="h-px flex-1 bg-border transition-colors duration-300 group-hover:bg-primary/40" aria-hidden />
              <span className="text-muted transition-colors duration-300 group-hover:text-primary [&>svg]:size-5">
                {step.icon}
              </span>
            </div>
            <h3 className="mt-5 text-lg font-semibold tracking-tight sm:text-xl">
              {step.title}
            </h3>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted sm:text-base">
              {step.body}
            </p>
          </RevealItem>
        ))}
      </RevealGroup>

      <Reveal as="section" className="pb-16 lg:pb-24">
        <SectionHeading
          eyebrow="Proof loop"
          title="One report can branch into real action"
          description="A checked report is routed to its ward. Then a volunteer cleanup, a civic crew, or both carry it to a reviewed, resolved state."
        />
        <div className="mt-7 sm:mt-9">
          <ResolutionFlow />
        </div>
      </Reveal>

      <LandingActionScene />

      <Reveal as="section" className="pb-16 lg:pb-24">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading
            eyebrow="Explore"
            title="Where to go next"
            description="Cleanups, standings, and the thinking behind UGIS."
          />
          <ButtonLink href="/report" className="sm:mb-1">
            Start a report
            <ArrowRightIcon className="size-4" />
          </ButtonLink>
        </div>
        <RevealGroup className="mt-7 grid border-t border-border sm:mt-9 md:grid-cols-2 md:gap-x-10 lg:gap-x-16">
          {EXPLORE.map((item) => (
            <RevealItem key={item.title}>
              <Link
                href={item.href}
                className="group flex items-start gap-4 border-b border-border py-5 transition-colors duration-200 sm:py-6"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-muted transition-colors duration-200 group-hover:bg-primary-soft group-hover:text-primary">
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold tracking-tight transition-colors duration-200 group-hover:text-primary sm:text-lg">
                    {item.title}
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-muted">
                    {item.description}
                  </span>
                </span>
                <span className="mt-2.5 flex shrink-0 items-center gap-1.5 text-sm font-medium text-muted transition-colors duration-200 group-hover:text-primary">
                  <span className="hidden sm:inline">{item.cta}</span>
                  <ArrowRightIcon className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
                </span>
              </Link>
            </RevealItem>
          ))}
        </RevealGroup>
        <p className="mt-6 max-w-3xl text-sm leading-relaxed text-muted sm:text-base">
          UGIS - final year project. Demo data is synthetic and the map uses
          open data; this is not a government service.
        </p>
      </Reveal>

      <Reveal as="section" className="pb-16 lg:pb-24">
        <Suspense fallback={<RecentReportsFallback />}>
          <RecentReports />
        </Suspense>
      </Reveal>
    </div>
  );
}

/**
 * The awaited half of the hero. Both calls are already tolerant of a dead API
 * — `allSettled` plus the "Live" placeholders below — so a backend outage
 * degrades three numbers rather than the page.
 */
async function HeroStatsData() {
  const [statsResult, hotspotsResult] = await Promise.allSettled([
    getComplaintStats(),
    getHotspots({ limit: 12 }),
  ]);

  return (
    <HeroStats
      stats={statsResult.status === "fulfilled" ? statsResult.value : null}
      hotspots={hotspotsResult.status === "fulfilled" ? hotspotsResult.value : []}
    />
  );
}

function HeroStats({
  stats,
  hotspots,
}: {
  stats: ComplaintStats | null;
  /** `null` while the counts are still in flight; `[]` once they failed. */
  hotspots: Hotspot[] | null;
}) {
  return (
    <dl className="mt-10 grid max-w-lg grid-cols-3 divide-x divide-border border-y border-border py-4 sm:mt-12">
      <HeroMetric label="Reports" value={stats?.total ?? "Live"} />
      <HeroMetric label="Resolved" value={stats?.resolved ?? "Live"} />
      <HeroMetric
        label="Hotspots"
        value={hotspots === null ? "Live" : hotspots.length || "0"}
      />
    </dl>
  );
}

function HeroMetric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="px-4 first:pl-0">
      <dt className="text-xs text-muted sm:text-sm">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">
        {typeof value === "number" ? <CountUp value={value} /> : value}
      </dd>
    </div>
  );
}

