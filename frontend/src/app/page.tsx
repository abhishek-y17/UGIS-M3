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
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
      {/*
        Two columns from lg upward. On a wide laptop a single centred column
        leaves the page looking sparse and the type undersized; the lookup card
        moving up alongside the hero also promotes tracking to a primary action.
      */}
      <section className="grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-12 lg:gap-12 lg:py-24">
        <div className="lg:col-span-7">
          <p className="animate-rise inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted sm:text-[0.8rem]">
            <span className="size-1.5 rounded-full bg-primary" aria-hidden />
            Bangalore · Greater Bengaluru Authority
          </p>

          <h1
            className="animate-rise mt-5 text-balance text-[2.15rem] font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.5rem] xl:text-[4rem]"
            style={{ animationDelay: "0.04s" }}
          >
            Fix the street you walk down every day.
          </h1>

          <p
            className="animate-rise mt-5 max-w-xl text-pretty leading-relaxed text-muted sm:text-lg lg:text-xl"
            style={{ animationDelay: "0.08s" }}
          >
            Photograph a civic issue, submit it in under a minute, and follow it
            through to resolution with a tracking code.
          </p>

          <div
            className="animate-rise mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row"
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
        </div>

        <div
          className="animate-rise lg:col-span-5"
          style={{ animationDelay: "0.16s" }}
        >
          <Card className="p-5 sm:p-6">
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

      <section className="grid gap-3 pb-12 sm:grid-cols-3 sm:gap-4 lg:pb-16">
        {STEPS.map((step, i) => (
          <Card
            key={step.title}
            className="animate-rise p-5 sm:p-6"
            style={{ animationDelay: `${0.2 + i * 0.04}s` }}
          >
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary sm:size-10">
              {step.icon}
            </span>
            <h2 className="mt-3.5 font-medium sm:text-lg">{step.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">
              {step.body}
            </p>
          </Card>
        ))}
      </section>

      <section className="pb-16 lg:pb-24">
        <Suspense fallback={<RecentReportsFallback />}>
          <RecentReports />
        </Suspense>
      </section>
    </div>
  );
}
