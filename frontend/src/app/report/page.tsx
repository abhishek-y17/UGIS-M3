import type { Metadata } from "next";
import { Suspense } from "react";

import { BackButton } from "@/components/BackButton";
import { ReportForm } from "@/components/ReportForm";

export const metadata: Metadata = {
  title: "Report an issue",
  description:
    "Photograph a civic issue, add your location, and get a tracking code.",
};

export default function ReportPage() {
  return (
    // Wide enough on desktop for the form plus the AI detection column
    // beside it; the form itself keeps its readable width.
    <div className="container-page max-w-2xl py-6 sm:py-10 lg:max-w-6xl lg:py-14">
      <BackButton fallback="/" />

      <header className="animate-rise mb-7 mt-4 max-w-2xl sm:mb-9">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl lg:text-[2.75rem]">
          Report an issue
        </h1>
        <p className="mt-2 leading-relaxed text-muted sm:text-lg">
          Takes about a minute. You&rsquo;ll get a tracking code to follow it
          through to resolution.
        </p>
      </header>

      <Suspense>
        <ReportForm />
      </Suspense>
    </div>
  );
}
