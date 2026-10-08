"use client";

import Image from "next/image";
import Link from "next/link";

import { photoUrl, type ComplaintSummary } from "@/lib/api";
import { ISSUE_LABELS, formatCoords, timeAgo } from "@/lib/format";
import { useTick } from "@/lib/useTick";
import { PinIcon } from "./icons";
import { StatusPill } from "./ui-styles";

/**
 * Row in the reports list. Mirrors the NammaPothole card: thumbnail, code,
 * coordinates, relative time, status.
 *
 * Client-side because `timeAgo` depends on the current clock — rendering it on
 * the server would produce a different string than the client and trip a
 * hydration mismatch. `useTick` returns null until mount, then refreshes the
 * label once a minute so it stays honest on a long-lived page.
 */
export function ReportCard({ report }: { report: ComplaintSummary }) {
  const tick = useTick();
  const relative = tick === null ? null : timeAgo(report.createdAt);

  return (
    <Link
      href={`/track/${report.trackingId}`}
      // `min-w-0`: this card is a CSS Grid item in RecentReports' list. A grid
      // item's default automatic minimum width is its content's min-content
      // size, not 0 — so a long address (real street names, or the "Ward N —
      // Name, Zone" fallback, roadmap 1.4.5) could force the whole card wider
      // than its track and overflow the page, even though the inner content
      // div already has its own `min-w-0` for the flex truncation to work.
      // Both are needed: one lets the text ellipsize, this one lets the card
      // itself shrink to the track width in the first place.
      className="group flex min-w-0 items-center gap-3.5 rounded-xl border border-border bg-surface p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-[var(--shadow-card)]"
    >
      <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-surface-muted">
        {report.thumbnailUrl ? (
          // next/image: root-relative src (/seed/… static, /uploads/… proxied to
          // the backend) is served through the optimizer, so the rail loads a
          // ~56px WebP instead of the full photo. Off-screen rows stay unfetched
          // until scrolled to.
          <Image
            src={photoUrl(report.thumbnailUrl)}
            alt=""
            fill
            sizes="56px"
            className="object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-muted/50">
            <PinIcon className="size-5" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-medium">
            {report.trackingId}
          </span>
          <span className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[0.7rem] text-muted">
            {ISSUE_LABELS[report.issueType]}
          </span>
        </div>
        <p className="mt-1 truncate text-xs text-muted">
          {report.addressText ?? formatCoords(report.latitude, report.longitude)}
        </p>
        {relative && (
          <p className="animate-fade mt-0.5 text-xs text-muted/80">{relative}</p>
        )}
      </div>

      <StatusPill status={report.status} className="shrink-0" />
    </Link>
  );
}

export function ReportCardSkeleton() {
  return (
    <div className="flex items-center gap-3.5 rounded-xl border border-border bg-surface p-3">
      <div className="skeleton size-14 shrink-0 rounded-lg" />
      <div className="flex-1 space-y-2">
        <div className="skeleton h-4 w-28 rounded" />
        <div className="skeleton h-3 w-40 rounded" />
      </div>
      <div className="skeleton h-6 w-20 rounded-full" />
    </div>
  );
}
