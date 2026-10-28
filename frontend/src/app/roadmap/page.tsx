import type { Metadata } from "next";

import { BackButton } from "@/components/BackButton";
import { Reveal, SectionHeading } from "@/components/ui";

export const metadata: Metadata = {
  title: "Roadmap",
  description:
    "From a working demo to city-scale action: what's live, what's next.",
};

type Status = "live" | "next" | "later";

const STAGES: { title: string; status: Status; items: string[] }[] = [
  {
    title: "Live today",
    status: "live",
    items: [
      "Photo reports with one-tap “Fill with AI”, which checks the photo so only potholes, garbage, and sewage can be filed",
      "Live city map of reports, with clustering",
      "Geo-tagging and automatic ward routing",
      "Tracking codes (BLR-XXXXXX) from report to resolution",
      "Points, tiers, and ward/zone/city leaderboards",
      "Citizen-led cleanups with geo-verified proof and admin review",
      "Hotspot detection (DBSCAN) with community-bin recommendations",
      "A synthetic Bengaluru dataset covering all issue types",
    ],
  },
  {
    title: "Next",
    status: "next",
    items: [
      "Drainage and footpath report categories",
      "Push notifications on status changes",
      "Integration hooks for real municipal complaint systems",
      "A richer admin review queue for cleanup proofs",
      "Verified-volunteer badges and cleanup scheduling",
      "In-app coordination for street-level cleanup crews",
    ],
  },
  {
    title: "Later",
    status: "later",
    items: [
      "Multi-city rollout on the existing data model",
      "An analytics dashboard for authorities (where issues concentrate, where infrastructure should change)",
      "A quick-commerce tie-up delivering cleanup equipment (gloves, bags, basic sanitary gear) to volunteers who accept a cleanup",
      "An infrastructure-recommendation engine ranking civic-works suggestions from clustered reports",
      "Open civic-data exports and municipal work-order integration",
    ],
  },
];

const DOT_CLASS: Record<Status, string> = {
  live: "bg-secondary",
  next: "bg-primary",
  later: "bg-muted",
};

const DOT_LABEL: Record<Status, string> = {
  live: "Live",
  next: "Next",
  later: "Later",
};

export default function RoadmapPage() {
  return (
    <div className="container-page max-w-5xl flex-1 py-6 sm:py-10 lg:py-14">
      <BackButton fallback="/" />
      <Reveal as="header">
        <SectionHeading
          eyebrow="What's live, what's next"
          title="From a working demo to city-scale action"
          description="Everything under 'Live today' runs end-to-end right now on synthetic data. Everything after it is where UGIS goes next."
        />
      </Reveal>

      <div className="next-grid mt-8 grid gap-3 sm:mt-10 sm:gap-4 lg:grid-cols-3">
        {STAGES.map((stage) => (
          <section
            key={stage.title}
            className="next-card flex flex-col rounded-2xl border border-border bg-surface p-5 shadow-[var(--shadow-card)] sm:p-6"
          >
            <div className="flex items-center gap-2">
              <span
                className={`size-2 rounded-full ${DOT_CLASS[stage.status]}`}
                aria-hidden
              />
              <h2 className="text-base font-semibold tracking-tight sm:text-lg">
                {stage.title}
              </h2>
            </div>
            <ul className="mt-4 space-y-3">
              {stage.items.map((item) => (
                <li key={item} className="flex gap-3 text-sm leading-relaxed">
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${DOT_CLASS[stage.status]}`}
                    aria-hidden
                  />
                  <span>
                    <span className="sr-only">{DOT_LABEL[stage.status]}: </span>
                    {item}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <p className="mt-8 max-w-3xl text-sm leading-relaxed text-muted">
        A clean city isn&rsquo;t a one-time drive. It&rsquo;s a habit — and a
        habit needs a loop that closes. That&rsquo;s what UGIS is building
        toward.
      </p>
    </div>
  );
}
