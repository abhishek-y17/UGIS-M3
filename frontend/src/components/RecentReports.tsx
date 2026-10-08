import { ReportCard } from "./ReportCard";
import { InboxIcon } from "./icons";
import { ButtonLink, EmptyState, Skeleton } from "./ui-styles";
import { ApiError, listComplaints, type ComplaintPage } from "@/lib/api";

type Failure = "offline" | "error";

/**
 * Live report list. Rendered on the server so the page arrives with real data,
 * and deliberately tolerant of the API being down — a dead backend degrades
 * this section rather than taking down the whole home page.
 *
 * The try/catch wraps only the fetch; JSX is built afterwards so a render-time
 * error can't be swallowed by this handler and misreported as a network fault.
 */
export async function RecentReports() {
  let page: ComplaintPage | null = null;
  let failure: Failure | null = null;

  try {
    page = await listComplaints({ size: 8 });
  } catch (err) {
    failure = err instanceof ApiError && err.isNetworkError ? "offline" : "error";
  }

  if (failure !== null) {
    return (
      <EmptyState
        icon={<InboxIcon />}
        title={failure === "offline" ? "Can't reach the server" : "Couldn't load reports"}
        description={
          failure === "offline"
            ? "The API doesn't seem to be running. Reports will appear here once it's back."
            : "Something went wrong loading recent reports. Try refreshing the page."
        }
      />
    );
  }

  if (page === null || page.items.length === 0) {
    return (
      <EmptyState
        icon={<InboxIcon />}
        title="No reports yet"
        description="Nothing has been reported so far. The first report will appear here the moment it's submitted."
        action={<ButtonLink href="/report">Report the first issue</ButtonLink>}
      />
    );
  }

  return (
    <>
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
          Recent reports
        </h2>
        <span className="text-sm text-muted">{page.totalItems} total</span>
      </div>
      {/* Two columns from md so wide screens aren't a single narrow ribbon. */}
      <div className="stagger grid gap-2.5 md:grid-cols-2">
        {page.items.map((report) => (
          <ReportCard key={report.trackingId} report={report} />
        ))}
      </div>
    </>
  );
}

export function RecentReportsFallback() {
  return (
    <>
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
          Recent reports
        </h2>
      </div>
      <div className="grid gap-2.5 md:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            className="flex items-center gap-3.5 rounded-xl border border-border bg-surface p-3"
          >
            <Skeleton className="size-14 shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-40" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
