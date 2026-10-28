import type { Metadata } from "next";

import { BackButton } from "@/components/BackButton";
import { Reveal, SectionHeading } from "@/components/ui";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "The honest answers — on the AI, the data, the points, and cleanup integrity.",
};

const GROUPS: {
  title: string;
  items: { question: string; answer: string }[];
}[] = [
  {
    title: "About the project",
    items: [
      {
        question: "Is any of the data real?",
        answer:
          "No. Every user, report, photo, and leaderboard entry is synthetic, seeded to make the demo feel alive.",
      },
      {
        question: "Where does it run today?",
        answer:
          "Built complete for Bengaluru, with a multi-city data model underneath. Scaling to another city is data onboarding, not a rewrite.",
      },
    ],
  },
  {
    title: "Reporting an issue",
    items: [
      {
        question: "How does the photo check work?",
        answer:
          "Add a photo and UGIS checks it straight away. If it shows a pothole, garbage, or sewage issue, the category and a short description are filled in for you, and you can edit them before submitting. A photo of anything else can't be submitted, which keeps the map free of junk reports.",
      },
      {
        question: "What issue types can it classify?",
        answer:
          "Three today: potholes, garbage, and sewage. Drainage and footpath reports are planned next; you may see a few of them on the map from earlier test data.",
      },
      {
        question: "What happens after I submit a report?",
        answer:
          "It's geo-tagged to the exact ward, dropped on the live map, routed to the right municipal body, and given a tracking code (BLR-XXXXXX) to follow from report to resolution.",
      },
      {
        question: "How is my location used?",
        answer:
          "Only to place the report: matched to a ward boundary, used to route, and plotted on the map. If a device blocks precise location, UGIS falls back to an approximate Bengaluru location and says so.",
      },
      {
        question: "What are hotspots?",
        answer:
          "When reports cluster at one place, UGIS groups them (DBSCAN spatial clustering) and recommends an infrastructure intervention, like a community bin, there.",
      },
    ],
  },
  {
    title: "Points and cleanups",
    items: [
      {
        question: "How do I earn points?",
        answer:
          "Submitting a report earns 10; a report you filed getting resolved earns 5 more; completing and verifying a cleanup earns 30. Tiers: Rookie (0), Contributor (50), Guardian (200), Champion (500).",
      },
      {
        question: "How does a citizen cleanup work?",
        answer:
          "Open issues appear on the map. Accept one, clean it up, and upload proof. The proof is geo-verified (a photo at the issue's location) and reviewed by an admin before points are awarded.",
      },
      {
        question: "How do you stop fake cleanups?",
        answer:
          "Two gates: proof must be geo-located at the issue site, and an admin reviews it before points land. Points follow verified outcomes, not claims.",
      },
    ],
  },
  {
    title: "Under the hood",
    items: [
      {
        question: "What happens to my photo during the check?",
        answer:
          "Your photo is sent to our server, where an image classifier decides whether it shows one of the three supported issues and suggests the category, severity, and a short description of the issue. The suggestion is only a draft; you can change it before submitting.",
      },
      {
        question: "What's the tech stack?",
        answer:
          "Next.js/React frontend, Spring Boot (Java) API, PostgreSQL + PostGIS, Supabase auth, MapLibre GL map, and a Python (FastAPI) service providing the AI-assisted classification.",
      },
    ],
  },
];

function Chevron() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="faq-chevron size-5 text-muted"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export default function FaqPage() {
  return (
    <div className="container-page max-w-4xl flex-1 py-6 sm:py-10 lg:py-14">
      <BackButton fallback="/" />
      <Reveal as="header">
        <SectionHeading
          eyebrow="Questions"
          title="How UGIS works"
          description="The honest answers — on the AI, the data, the points, and cleanup integrity."
        />
      </Reveal>

      <div className="mt-8 grid gap-3 sm:mt-10 sm:gap-4">
        {GROUPS.map((group, groupIndex) => (
          <Reveal
            as="section"
            key={group.title}
            className="rounded-2xl border border-border bg-surface p-5 shadow-[var(--shadow-card)] sm:p-6"
          >
            <h2 className="text-xs font-semibold uppercase tracking-wide text-primary">
              {group.title}
            </h2>
            <div className="mt-2 divide-y divide-border">
              {group.items.map((item, itemIndex) => (
                <details
                  key={item.question}
                  className="faq-item group"
                  // First question of the first group starts open so the page
                  // never looks like a wall of closed rows.
                  open={groupIndex === 0 && itemIndex === 0}
                >
                  <summary className="flex items-center justify-between gap-4 py-4 text-sm font-semibold tracking-tight transition-colors hover:text-primary sm:text-base">
                    {item.question}
                    <Chevron />
                  </summary>
                  <p className="pb-4 text-sm leading-relaxed text-muted sm:text-base">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </Reveal>
        ))}
      </div>
    </div>
  );
}
