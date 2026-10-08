import type { Metadata } from "next";

import { BackButton } from "@/components/BackButton";
import { LeaderboardView } from "@/components/LeaderboardView";
import { ScrollToAnchorOnLoad } from "@/components/ScrollOnLoad";

export const metadata: Metadata = {
  title: "Leaderboard",
  description:
    "Who is reporting civic issues across Greater Bengaluru — overall, and by zone and ward.",
};

/**
 * Standings (roadmap 6.5).
 *
 * <p>A server component wrapping a client one: the heading and metadata are
 * static, and only the boards themselves need state. Nothing is fetched here —
 * standings change as people report, and rendering them on the server would
 * hand out a snapshot that is stale the moment it is cached.
 */
export default function LeaderboardPage() {
  return (
    <div className="container-page max-w-3xl flex-1 py-6 sm:py-10">
      <BackButton fallback="/" />
      <header className="animate-rise">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Leaderboard
        </h1>
        <p className="mt-2 max-w-prose leading-relaxed text-pretty text-muted">
          Citizens who report the most across Greater Bengaluru. Zone and ward
          standings count only the points earned from reports filed there.
        </p>
      </header>

      <div
        id="leaderboard-standings"
        className="animate-rise mt-6 scroll-mt-20"
        style={{ animationDelay: "0.05s" }}
      >
        <ScrollToAnchorOnLoad targetId="leaderboard-standings" />
        <LeaderboardView />
      </div>
    </div>
  );
}
