import type { ComplaintStatus } from "@/lib/api";
import { STATUS_LABELS, STATUS_SEQUENCE, formatDateTime } from "@/lib/format";
import { CheckIcon } from "./icons";

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

const DESCRIPTIONS: Record<ComplaintStatus, string> = {
  REPORTED: "Your report is logged and queued for review.",
  IN_PROGRESS: "The ward team has picked this up.",
  RESOLVED: "The issue has been marked fixed.",
};

/**
 * Reported → In progress → Resolved (roadmap 1.5.3).
 *
 * Only the first and current steps have real timestamps — the API doesn't yet
 * record a per-transition history, so future steps deliberately show no date
 * rather than a fabricated one.
 */
export function StatusTimeline({
  status,
  createdAt,
  updatedAt,
}: {
  status: ComplaintStatus;
  createdAt: string;
  updatedAt: string;
}) {
  const currentIndex = STATUS_SEQUENCE.indexOf(status);

  return (
    <ol className="relative">
      {STATUS_SEQUENCE.map((step, index) => {
        const done = index < currentIndex;
        const current = index === currentIndex;
        const reached = done || current;
        const last = index === STATUS_SEQUENCE.length - 1;

        const timestamp =
          index === 0
            ? createdAt
            : current && updatedAt !== createdAt
              ? updatedAt
              : null;

        return (
          <li key={step} className="flex gap-4 pb-7 last:pb-0">
            <div className="flex flex-col items-center">
              <span
                className={cx(
                  "flex size-8 shrink-0 items-center justify-center rounded-full ring-4 transition-colors",
                  reached
                    ? "bg-primary text-primary-contrast ring-primary-soft"
                    : "bg-surface-muted text-muted/50 ring-transparent",
                  current && "animate-pulse-ring",
                )}
              >
                {done ? (
                  <CheckIcon className="size-4" />
                ) : (
                  <span className="size-2 rounded-full bg-current" />
                )}
              </span>
              {!last && (
                <span
                  className={cx(
                    "mt-1 w-0.5 flex-1 rounded-full transition-colors",
                    done ? "bg-primary" : "bg-border",
                  )}
                />
              )}
            </div>

            <div className={cx("flex-1 pt-1", !reached && "opacity-45")}>
              <p className="text-sm font-medium">{STATUS_LABELS[step]}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-muted">
                {DESCRIPTIONS[step]}
              </p>
              {timestamp && (
                <p className="mt-1 text-xs text-muted/80">
                  {formatDateTime(timestamp)}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
