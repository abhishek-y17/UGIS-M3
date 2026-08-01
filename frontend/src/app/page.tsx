import { Suspense } from "react";

import {
  RecentReports,
  RecentReportsFallback,
} from "@/components/RecentReports";
import { TrackLookup } from "@/components/TrackLookup";
import { CameraIcon, PinIcon, SearchIcon } from "@/components/icons";
import { ButtonLink, Card } from "@/components/ui";

const STEPS = [
  {
    icon: <CameraIcon />,
    title: "Photograph it",
    body: "Open the camera, capture the pothole, garbage pile, or broken light.",
  },
  {
    icon: <PinIcon />,
    title: "We tag the spot",
    body: "Your location is captured automatically and pinned to the ward.",
  },
  {
    icon: <SearchIcon />,
    title: "Track it",
    body: "Keep the code and follow the report through to resolution.",
  },
];

export default function Home() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
      <section className="py-14 sm:py-20">
        <p className="animate-rise inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted">
          <span className="size-1.5 rounded-full bg-primary" aria-hidden />
          Bangalore · Greater Bengaluru Authority
        </p>

        <h1
          className="animate-rise mt-5 text-balance text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl"
          style={{ animationDelay: "0.04s" }}
        >
          Fix the street you
          <br />
          walk down every day.
        </h1>

        <p
          className="animate-rise mt-5 max-w-xl text-pretty text-lg leading-relaxed text-muted"
          style={{ animationDelay: "0.08s" }}
        >
          Photograph a civic issue, submit it in under a minute, and follow it
          through to resolution with a tracking code.
        </p>

        <div
          className="animate-rise mt-8 flex flex-col gap-3 sm:flex-row"
          style={{ animationDelay: "0.12s" }}
        >
          <ButtonLink href="/report" size="lg" className="sm:px-8">
            <CameraIcon className="size-5" />
            Report an issue
          </ButtonLink>
          <ButtonLink href="/track" variant="secondary" size="lg">
            Track a report
          </ButtonLink>
        </div>
      </section>

      <section className="grid gap-3 pb-14 sm:grid-cols-3">
        {STEPS.map((step, i) => (
          <Card
            key={step.title}
            className="animate-rise p-5"
            style={{ animationDelay: `${0.16 + i * 0.04}s` }}
          >
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary">
              {step.icon}
            </span>
            <h2 className="mt-3.5 font-medium">{step.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              {step.body}
            </p>
          </Card>
        ))}
      </section>

      <section className="pb-14">
        <Card className="p-5">
          <h2 className="mb-1 font-medium">Already reported something?</h2>
          <p className="mb-4 text-sm text-muted">
            Enter your tracking code to see where it stands.
          </p>
          <TrackLookup />
        </Card>
      </section>

      <section className="pb-20">
        <Suspense fallback={<RecentReportsFallback />}>
          <RecentReports />
        </Suspense>
      </section>
    </div>
  );
}
