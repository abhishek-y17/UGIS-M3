import type { Metadata } from "next";

import { TrackLookup } from "@/components/TrackLookup";
import { ButtonLink, Card } from "@/components/ui";

export const metadata: Metadata = {
  title: "Track a report",
  description: "Enter your UGIS tracking code to see the status of your report.",
};

export default function TrackPage() {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-12 sm:px-6">
      <div className="animate-rise">
        <h1 className="text-3xl font-semibold tracking-tight">
          Track a report
        </h1>
        <p className="mt-2 leading-relaxed text-muted">
          Enter the code you were given when you submitted.
        </p>
      </div>

      <Card className="animate-rise mt-7 p-5" style={{ animationDelay: "0.08s" }}>
        <TrackLookup autoFocus />
      </Card>

      <p
        className="animate-rise mt-8 text-center text-sm text-muted"
        style={{ animationDelay: "0.16s" }}
      >
        Don&rsquo;t have a code yet?{" "}
        <ButtonLink href="/report" variant="ghost" size="sm" className="px-1.5">
          Report an issue
        </ButtonLink>
      </p>
    </div>
  );
}
