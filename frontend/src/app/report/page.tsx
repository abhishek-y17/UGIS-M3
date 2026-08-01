import type { Metadata } from "next";
import Link from "next/link";

import { ReportForm } from "@/components/ReportForm";
import { ArrowLeftIcon } from "@/components/icons";

export const metadata: Metadata = {
  title: "Report an issue",
  description:
    "Photograph a civic issue, add your location, and get a tracking code.",
};

export default function ReportPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        Back
      </Link>

      <header className="animate-rise mb-8">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Report an issue
        </h1>
        <p className="mt-2 leading-relaxed text-muted">
          Takes about a minute. You&rsquo;ll get a tracking code to follow it
          through to resolution.
        </p>
      </header>

      <ReportForm />
    </div>
  );
}
