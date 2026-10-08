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
  FeatureCard,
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
    body: "Capture the pothole, garbage pile, broken footpath, or water leak from your phone.",
  },
  {
    icon: <PinIcon />,
    title: "AI tags the spot",
    body: "The issue is classified, pinned to the map, and routed with ward context.",
  },
  {
    icon: <SearchIcon />,
    title: "Track the fix",
    body: "Use the tracking code to follow Reported, In progress, and Resolved states.",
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
      <section className="relative isolate grid items-center gap-8 py-8 sm:py-12 lg:grid-cols-12 lg:gap-14 lg:py-18 xl:py-20">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-16 -z-10 h-[34rem] bg-[radial-gradient(ellipse_58%_50%_at_18%_16%,color-mix(in_oklab,var(--primary)_22%,transparent),transparent_60%),radial-gradient(ellipse_52%_46%_at_80%_74%,color-mix(in_oklab,var(--secondary)_18%,transparent),transparent_62%)] blur-2xl"
        />
        <div className="stagger lg:col-span-7 xl:col-span-7">
          <p className="text-sm font-semibold uppercase tracking-wide text-primary sm:text-base">
            Spot it. Fix it.
          </p>

          <h1 className="mt-3 text-balance text-[2.35rem] font-semibold leading-[1.04] tracking-tight sm:text-5xl lg:text-6xl xl:text-7xl">
            Fix the street you walk down every day.
          </h1>

          <p className="mt-5 max-w-2xl text-pretty leading-relaxed text-muted sm:text-lg lg:text-xl">
            Photograph a civic issue, let AI shape the report, and track the
            outcome from your phone.
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:mt-9 sm:flex-row">
            <ButtonLink
              href="/report"
              size="lg"
              className="bg-gradient-to-br from-primary to-primary-deep shadow-[var(--shadow-lift)] sm:px-8"
            >
              <CameraIcon className="size-5" />
              Report an issue
            </ButtonLink>
            <ButtonLink href="/map" variant="secondary" size="lg">
              <MapIcon className="size-5" />
              See the map
            </ButtonLink>
          </div>

          <div className="mt-4 sm:max-w-xs">
            <DemoLoginButton next="/profile" label="Explore as a demo citizen" />
          </div>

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
        className="grid gap-3 pb-12 sm:grid-cols-3 sm:gap-4 lg:gap-6 lg:pb-16"
      >
        {STEPS.map((step, index) => (
          <FeatureCard
            key={step.title}
            icon={step.icon}
            title={`${index + 1}. ${step.title}`}
            description={step.body}
            tone="primary"
          />
        ))}
      </RevealGroup>

      <Reveal as="section" className="pb-12 lg:pb-16">
        <SectionHeading
          eyebrow="Proof loop"
          title="One report can branch into real action"
          description="The loop stays legible on a phone: report, classify, route, then either a citizen cleanup or civic crew action moves toward verification and resolution."
        />
        <div className="relative mt-6 sm:mt-7">
          <div
            aria-hidden
            className="pointer-events-none absolute -inset-x-4 -top-10 -z-10 h-72 bg-[radial-gradient(ellipse_at_50%_10%,color-mix(in_oklab,var(--primary)_14%,transparent),transparent_64%),radial-gradient(ellipse_at_58%_88%,color-mix(in_oklab,var(--secondary)_13%,transparent),transparent_62%)]"
          />
          <ResolutionFlow />
        </div>
      </Reveal>

      <LandingActionScene />

      <Reveal as="section" className="pb-12 lg:pb-16">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading
            eyebrow="Explore"
            title="Where to go next"
            description="Every card here opens a real route, so mobile users can move straight into the next action or pitch detail."
          />
          <ButtonLink href="/report" className="sm:mb-1">
            Start a report
            <ArrowRightIcon className="size-4" />
          </ButtonLink>
        </div>
        <RevealGroup className="mt-6 grid gap-3 sm:mt-7 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 lg:gap-5">
          {EXPLORE.map((item) => (
            <RevealItem key={item.title} className="h-full">
              <Link
                href={item.href}
                className="next-card block h-full rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5"
              >
                <span className="next-card-icon flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary-soft text-secondary ring-1 ring-inset ring-secondary/20">
                  {item.icon}
                </span>
                <span className="mt-4 block text-base font-semibold tracking-tight sm:text-lg">
                  {item.title}
                </span>
                <span className="mt-1.5 block text-sm leading-relaxed text-muted">
                  {item.description}
                </span>
                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-secondary">
                  {item.cta}
                  <span className="next-card-arrow" aria-hidden>
                    {"->"}
                  </span>
                </span>
              </Link>
            </RevealItem>
          ))}
        </RevealGroup>
        <p className="mt-6 max-w-3xl text-sm leading-relaxed text-muted sm:text-base">
          Built for the Bengaluru demo with synthetic data and open map context.
          Spotix is an independent prototype, not a government service.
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
    <dl className="mt-7 grid max-w-xl grid-cols-3 gap-2 rounded-2xl border border-border bg-surface/70 p-2 shadow-[var(--shadow-card)] sm:mt-9 sm:gap-3 sm:p-3">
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
  const display = typeof value === "number" ? value.toLocaleString("en-IN") : value;
  return (
    <div className="rounded-xl bg-surface-muted/70 px-3 py-2.5 text-center">
      <dt className="text-[0.68rem] font-medium uppercase text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums tracking-tight sm:text-2xl">
        {display}
      </dd>
    </div>
  );
}

