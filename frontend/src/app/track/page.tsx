import type { Metadata } from "next";

import { BackButton } from "@/components/BackButton";
import { TrackLookup } from "@/components/TrackLookup";
import { ButtonLink, Card } from "@/components/ui";

export const metadata: Metadata = {
  title: "Track a report",
  description: "Enter your UGIS tracking code to see the status of your report.",
};

export default function TrackPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-10 lg:justify-center lg:py-16">
      <BackButton fallback="/" />

      <div className="animate-rise mt-4">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Track a report
        </h1>
        <p className="mt-2 leading-relaxed text-muted sm:text-lg">
          Enter the code you were given when you submitted.
        </p>
      </div>

      <Card
        className="animate-rise mt-6 p-5 sm:mt-7 sm:p-6"
        style={{ animationDelay: "0.06s" }}
      >
        <TrackLookup autoFocus />
      </Card>

      <p
        className="animate-rise mt-7 text-center text-sm text-muted sm:mt-8"
        style={{ animationDelay: "0.12s" }}
      >
        Don&rsquo;t have a code yet?{" "}
        <ButtonLink href="/report" variant="ghost" size="sm" className="px-1.5">
          Report an issue
        </ButtonLink>
      </p>
    </div>
  );
}
