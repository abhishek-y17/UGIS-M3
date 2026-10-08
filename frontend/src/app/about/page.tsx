import type { Metadata } from "next";

import { BackButton } from "@/components/BackButton";
import { Reveal, SectionHeading } from "@/components/ui";

export const metadata: Metadata = {
  title: "About",
  description:
    "The thesis behind Spotix: reporting was never the problem. Staying was.",
};

const SECTIONS: { heading: string; body: string }[] = [
  {
    heading: "The everyday reality",
    body: "Potholes, garbage, broken footpaths, overflowing drains are everywhere. Tools to report already exist: photograph it, tag the municipality, and wait — a month, three, or never. The loop dies at “submitted”, so next time people don’t bother.",
  },
  {
    heading: "What Swachh Bharat taught us",
    body: "India’s largest cleanliness drive proved mobilisation is possible, but a drive is an event, not a habit. Once the cameras left, motivation left. The missing piece was never reporting. It was retention — a durable, personal reason to keep participating.",
  },
  {
    heading: "The Spotix loop",
    body: "A report is classified, geo-tagged to its exact ward, mapped, and routed to the right municipal body with a tracking code. Then the part no one else does: a citizen can take the issue on themselves — accept a cleanup, rally their street, get it done, and upload geo-verified proof. The status moves all the way to “resolved,” and the citizen sees it happen.",
  },
  {
    heading: "Why we gamified civic action",
    body: "Points, tiers, and ward leaderboards are the retention engine, not a gimmick. Every action earns points; enough points move you up a tier (Rookie → Contributor → Guardian → Champion); your ward sees who shows up. A one-time good deed becomes a standing you maintain.",
  },
  {
    heading: "From reports to outcomes",
    body: "When the same spot is trashed repeatedly, Spotix clusters the reports, flags a hotspot, and translates it into an infrastructure ask — a community bin, higher collection frequency, or a drainage inspection at the exact coordinate. Reports become outcomes.",
  },
  {
    heading: "How it’s built",
    body: "Full-stack, mobile-first: Next.js web app, Spring Boot API, PostgreSQL + PostGIS, Supabase auth, MapLibre map, and a Python service calling an OpenAI vision model to read report photos. Built with Codex; classifier powered by an OpenAI vision model. Runs end-to-end on a synthetic Bengaluru dataset with a multi-city data model underneath.",
  },
];

export default function AboutPage() {
  return (
    <div className="container-page max-w-4xl flex-1 py-6 sm:py-10 lg:py-14">
      <BackButton fallback="/" />
      <Reveal as="header">
        <SectionHeading
          eyebrow="The thesis"
          title="Reporting was never the problem. Staying was."
          description="India doesn't lack civic complaints. It lacks a reason for citizens to keep showing up after the photo is taken. Spotix is built around that gap."
        />
      </Reveal>

      <div className="next-grid mt-8 grid gap-3 sm:mt-10 sm:gap-4">
        {SECTIONS.map((section) => (
          <article
            key={section.heading}
            className="next-card rounded-2xl border border-border bg-surface p-5 shadow-[var(--shadow-card)] sm:p-6"
          >
            <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
              {section.heading}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
              {section.body}
            </p>
          </article>
        ))}
      </div>

      <p className="mt-8 max-w-3xl text-sm leading-relaxed text-muted">
        Spotix is an independent prototype built for a demo — not a government
        service. But the loop it proves is real: civic action that finally
        sticks.
      </p>
    </div>
  );
}
