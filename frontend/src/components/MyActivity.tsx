"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import {
  getMyCleanups,
  getMyComplaints,
  type ComplaintSummary,
  type MyCleanupSummary,
} from "@/lib/api";
import { ISSUE_LABELS, formatDateTime, timeAgo } from "@/lib/format";
import { BroomIcon, InboxIcon } from "./icons";
import { Card, EmptyState, Skeleton, StatusPill, cx } from "./ui-styles";

const PARTICIPANT_STATUS_LABELS: Record<MyCleanupSummary["participantStatus"], string> = {
  INVITED: "Invited",
  REQUESTED: "Requested - waiting for approval",
  APPROVED: "Approved participant",
  REJECTED: "Request not approved",
};

const CLEANUP_STATUS_LABELS: Record<MyCleanupSummary["cleanupStatus"], string> = {
  ACCEPTED: "Locked — awaiting proof",
  PROOF_SUBMITTED: "Proof submitted — awaiting review",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
};

/**
 * The signed-in citizen's own activity (roadmap 7.5): reports they filed and
 * cleanups they own. Self-scoped entirely on the backend — see
 * `ComplaintService#mine` and `CleanupService#mine` — this component just
 * renders whatever those two endpoints hand back for the current session.
 *
 * Deliberately not "cleanups I participated in": participant names are free
 * text, never linked to an account (see PointsAction.ISSUE_RESOLVED), so
 * there is no reliable, ambiguity-free way to match a name back to this
 * caller without risking showing someone else's activity.
 */
export function MyActivity() {
  const [reports, setReports] = useState<ComplaintSummary[] | null>(null);
  const [cleanups, setCleanups] = useState<MyCleanupSummary[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getMyComplaints({ size: 20 }, controller.signal),
      getMyCleanups({ size: 20 }, controller.signal),
    ])
      .then(([reportPage, cleanupPage]) => {
        setReports(reportPage.items);
        setCleanups(cleanupPage.items);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(true);
      });
    return () => controller.abort();
  }, []);

  const loading = reports === null || cleanups === null;

  return (
    <div className="stagger mt-8 space-y-5">
      <h2 className="text-sm font-medium text-muted">My activity</h2>

      {error && (
        <Card className="p-5 text-sm text-muted">
          Your activity couldn&rsquo;t be loaded. Try reloading the page.
        </Card>
      )}

      {!error && loading && (
        <Card className="space-y-3 p-5">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
        </Card>
      )}

      {!error && !loading && (
        <>
          <ActivitySection
            icon={<InboxIcon className="size-4" />}
            title="Reports you filed"
            emptyText="You haven’t filed a report yet."
          >
            {reports.map((r) => (
              <li key={r.trackingId}>
                <Link
                  href={`/track/${encodeURIComponent(r.trackingId)}`}
                  className="flex items-center gap-2 px-4 py-3 transition-colors hover:bg-surface-muted sm:gap-3 sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {ISSUE_LABELS[r.issueType]}{" "}
                      <span className="font-mono text-xs font-normal text-muted">
                        {r.trackingId}
                      </span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {r.wardLabel ?? r.addressText ?? "Location on file"} ·{" "}
                      {timeAgo(r.createdAt)}
                    </p>
                  </div>
                  <StatusPill status={r.status} className="shrink-0" />
                </Link>
              </li>
            ))}
          </ActivitySection>

          <ActivitySection
            icon={<BroomIcon className="size-4" />}
            title="Cleanup activity"
            emptyText="You haven’t joined a cleanup yet."
          >
            {cleanups.map((c, i) => (
              <li key={`${c.complaintTrackingId}-${i}`}>
                <Link
                  href={`/track/${encodeURIComponent(c.complaintTrackingId)}`}
                  className="flex items-center gap-2 px-4 py-3 transition-colors hover:bg-surface-muted sm:gap-3 sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {ISSUE_LABELS[c.complaintIssueType]}{" "}
                      <span className="font-mono text-xs font-normal text-muted">
                        {c.complaintTrackingId}
                      </span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {c.owner ? "Owner" : PARTICIPANT_STATUS_LABELS[c.participantStatus]}
                      {" · "}
                      {c.wardLabel ?? "Location on file"}
                      {c.plannedAt && ` · planned ${formatDateTime(c.plannedAt)}`}
                    </p>
                  </div>
                  <span
                    className={cx(
                      "shrink-0 text-right text-xs font-medium",
                      c.cleanupStatus === "VERIFIED" && "text-primary",
                      c.cleanupStatus === "REJECTED" && "text-muted",
                    )}
                  >
                    {c.owner
                      ? CLEANUP_STATUS_LABELS[c.cleanupStatus]
                      : PARTICIPANT_STATUS_LABELS[c.participantStatus]}
                  </span>
                </Link>
              </li>
            ))}
          </ActivitySection>
        </>
      )}
    </div>
  );
}

function ActivitySection({
  icon,
  title,
  emptyText,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  emptyText: string;
  children: React.ReactNode;
}) {
  const isEmpty = Array.isArray(children) && children.length === 0;
  return (
    <div>
      <h3 className="mb-2 flex items-center gap-2 text-xs font-medium text-muted">
        {icon}
        {title}
      </h3>
      {isEmpty ? (
        <Card>
          <EmptyState icon={icon} title={title} description={emptyText} />
        </Card>
      ) : (
        <Card className="divide-y divide-border overflow-hidden">
          <ol>{children}</ol>
        </Card>
      )}
    </div>
  );
}
