"use client";

import { useEffect } from "react";

/**
 * The browser's own navigation entry for this document. `type` tells a first
 * visit / link click ("navigate") apart from a refresh ("reload") and a
 * Back/Forward trip ("back_forward"), so scroll helpers can stay out of the
 * way when the user expects their previous position restored.
 */
function navigationType(): NavigationTimingType | null {
  const [entry] = performance.getEntriesByType(
    "navigation",
  ) as PerformanceNavigationTiming[];
  return entry?.type ?? null;
}

/**
 * Pins the page to the very top on a load or refresh (but not on a
 * Back/Forward trip). Used on the landing page, whose hero animates in from
 * the top and should never open part-way down.
 */
export function ScrollTopOnLoad() {
  useEffect(() => {
    if (navigationType() !== "back_forward") {
      window.scrollTo(0, 0);
    }
  }, []);

  return null;
}

/**
 * On a refresh, scrolls the element with `targetId` to the top of the
 * viewport — its `scroll-mt-*` utility clears the sticky site header. Used on
 * the leaderboard so reloading for fresh standings lands on the rankings
 * rather than back at the page title.
 */
export function ScrollToAnchorOnLoad({ targetId }: { targetId: string }) {
  useEffect(() => {
    if (navigationType() !== "reload") return;
    document
      .getElementById(targetId)
      ?.scrollIntoView({ block: "start", behavior: "auto" });
  }, [targetId]);

  return null;
}
