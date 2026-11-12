"use client";

import { useState } from "react";

import type { Classification, ClassificationReason, Detection, IssueType } from "@/lib/api";
import { ISSUE_LABELS } from "@/lib/format";
import { AlertIcon, CheckIcon } from "./icons";
import { cx, Spinner } from "./ui-styles";

/**
 * The photo gates the report: "Fill with AI" checks it, and only a photo
 * checked as one of REPORTABLE_ISSUES can be filed. `error` means the check
 * itself failed, so the citizen may pick the category by hand rather than
 * being stuck.
 */
export type PhotoCheck = "idle" | "checking" | "accepted" | "rejected" | "error";

/** Theme-aware issue colours from globals.css, matching the map pins. */
const ISSUE_COLOR: Partial<Record<IssueType, string>> = {
  POTHOLE: "var(--issue-pothole)",
  GARBAGE: "var(--issue-garbage)",
  SEWAGE: "var(--issue-sewage)",
};

const REJECTED_REASON: Record<ClassificationReason, string> = {
  not_supported:
    "This photo doesn’t show a pothole, garbage or sewage issue. UGIS only accepts these three for now. Take a clear photo of the problem itself.",
  low_confidence:
    "A pothole, garbage or sewage issue may be there, but not clearly enough to be sure. Try a closer, well-lit photo of the problem.",
  bad_image: "The photo couldn’t be read. Try choosing it again.",
  unavailable: "The photo checker didn’t answer.",
};

const SEVERITY_LABEL = { low: "Low", medium: "Medium", high: "High" } as const;

function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

/**
 * What "Fill with AI" found: the photo with a box around each issue, or a
 * clear "nothing found" / "couldn't check" state. Boxes come as 0..1
 * fractions of the image, so they are placed with plain percentages over a
 * wrapper that has exactly the photo's aspect ratio.
 */
export function DetectionPanel({
  photoUrl,
  check,
  result,
  onRetry,
  onChooseAgain,
  variant,
}: {
  photoUrl: string | null;
  check: PhotoCheck;
  result: Classification | null;
  onRetry: () => void;
  onChooseAgain: () => void;
  /** `aside`: the desktop column beside the photo. `inline`: under the button on phones. */
  variant: "aside" | "inline";
}) {
  const inline = variant === "inline";
  // On phones the picker already shows the photo and the button shows the
  // "checking" state, so the inline panel only appears once there's a result.
  if (inline && (check === "idle" || check === "checking" || !photoUrl)) return null;

  const detections = check === "accepted" ? (result?.detections ?? []) : [];

  const status =
    check === "rejected" ? (
      <Unsuccessful
        title="No supported issue detected"
        detail={REJECTED_REASON[result?.reason ?? "not_supported"]}
        action="Choose another photo"
        onAction={onChooseAgain}
      />
    ) : check === "error" ? (
      <Unsuccessful
        title={"Couldn’t check the photo"}
        detail={`${REJECTED_REASON[result?.reason ?? "unavailable"]} Try again, or pick the category yourself.`}
        action="Try again"
        onAction={onRetry}
        tone="muted"
      />
    ) : (
      // Same card, and at least the same height, as the Fill with AI bar beside it.
      <div className="flex min-h-[71px] items-center rounded-2xl border border-border bg-surface p-3.5">
        {check === "accepted" && result ? (
          <AcceptedSummary result={result} detections={detections} />
        ) : check === "checking" ? (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Spinner className="size-4 text-primary" />
            Looking for a pothole, garbage or sewage&hellip;
          </p>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted">
            <BoxIcon className="size-5 shrink-0 text-primary" />
            {photoUrl
              ? "Tap Fill with AI. The issue it finds is boxed on the photo."
              : "Add a photo, then tap Fill with AI to mark the issue."}
          </p>
        )}
      </div>
    );

  return (
    <>
      {!inline && (
        // Same style and spacing as the form's "Photo required" label, so
        // the panel lines up with the photo beside it.
        <span className="mb-1.5 block text-sm font-medium">
          AI detection <span className="text-muted">result</span>
        </span>
      )}
      <section
        aria-label="AI detection result"
        aria-live="polite"
        className={cx(inline && "animate-pop mt-3")}
      >
        {photoUrl ? (
          <AnnotatedPhoto
            // A new photo URL means a new photo: reset the measured size.
            key={photoUrl}
            src={photoUrl}
            detections={detections}
            scanning={check === "checking"}
            dimmed={check === "rejected" || check === "error"}
          />
        ) : (
          <EmptyState />
        )}
        <div className="mt-3">{status}</div>
      </section>
    </>
  );
}

/** As tall as the photo picker's two tiles beside it. */
function EmptyState() {
  return (
    <div className="flex h-33 flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border bg-surface-muted/50 px-6 text-center">
      <BoxIcon className="size-7 text-muted" />
      <p className="text-sm font-medium">No photo yet</p>
    </div>
  );
}

function AnnotatedPhoto({
  src,
  detections,
  scanning,
  dimmed,
}: {
  src: string;
  detections: Detection[];
  scanning: boolean;
  dimmed: boolean;
}) {
  const [ratio, setRatio] = useState<number | null>(null);

  return (
    // Framed exactly like the upload preview: same border, radius and backdrop.
    <div className="flex justify-center overflow-hidden rounded-2xl border border-border bg-surface-muted">
      <div
        className="relative max-w-full"
        style={
          ratio
            ? // As wide as the column, unless that makes the photo taller than
              // 20rem, the same cap as the upload preview beside it.
              { aspectRatio: String(ratio), width: `min(100%, calc(20rem * ${ratio}))` }
            : { width: "100%", aspectRatio: "4 / 3" }
        }
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={
            detections.length
              ? `Your photo, with ${detections.length} detected ${detections.length === 1 ? "area" : "areas"} marked`
              : "Your photo"
          }
          onLoad={(e) => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            if (w && h) setRatio(w / h);
          }}
          className={cx(
            "absolute inset-0 size-full object-cover transition-[opacity,filter] duration-300",
            dimmed && "opacity-60 grayscale-[0.6]",
            !ratio && "opacity-0",
          )}
        />

        {scanning && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 -translate-x-full animate-[shimmer_1.3s_ease-in-out_infinite] bg-[linear-gradient(90deg,transparent,color-mix(in_oklab,var(--primary)_22%,transparent),transparent)]"
          />
        )}

        {ratio &&
          detections.map((detection, index) => (
            <DetectionBox key={index} detection={detection} index={index} />
          ))}
      </div>
    </div>
  );
}

function DetectionBox({ detection, index }: { detection: Detection; index: number }) {
  const { box, issueType, confidence } = detection;
  const color = ISSUE_COLOR[issueType] ?? "var(--primary)";
  // Too close to the top edge for the tag to sit above the box: tuck it inside.
  const tagInside = box.y < 0.09;

  return (
    <div
      aria-hidden
      data-testid="detection-box"
      className="animate-pop absolute rounded-[6px] border-2"
      style={{
        left: percent(box.x),
        top: percent(box.y),
        width: percent(box.width),
        height: percent(box.height),
        borderColor: color,
        backgroundColor: `color-mix(in oklab, ${color} 12%, transparent)`,
        boxShadow: "0 0 0 1px rgb(0 0 0 / 0.25)",
        animationDelay: `${120 + index * 70}ms`,
      }}
    >
      <span
        className={cx(
          "absolute whitespace-nowrap rounded-[5px] px-1.5 py-0.5 text-[0.7rem] font-semibold leading-tight text-white shadow-sm",
          tagInside ? "left-0.5 top-0.5" : "-left-0.5 bottom-full mb-0.5",
        )}
        style={{ backgroundColor: color }}
      >
        {ISSUE_LABELS[issueType]} {percent(confidence)}
      </span>
    </div>
  );
}

function AcceptedSummary({
  result,
  detections,
}: {
  result: Classification;
  detections: Detection[];
}) {
  const color = ISSUE_COLOR[result.issueType] ?? "var(--primary)";
  const counts = detections.reduce<Partial<Record<IssueType, number>>>((acc, d) => {
    acc[d.issueType] = (acc[d.issueType] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="animate-fade space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-semibold text-white"
          style={{ backgroundColor: color }}
        >
          <CheckIcon className="size-4" />
          {ISSUE_LABELS[result.issueType]}
        </span>
        <span className="rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium tabular-nums">
          {percent(result.confidence)} sure
        </span>
        <span className="rounded-full bg-surface-muted px-2.5 py-1 text-xs font-medium">
          {SEVERITY_LABEL[result.severity]} severity
        </span>
      </div>
      <p className="text-sm text-muted">
        {detections.length === 0
          ? "Detected, but the exact area wasn’t marked."
          : `${Object.entries(counts)
              .map(([type, n]) => `${n} ${ISSUE_LABELS[type as IssueType].toLowerCase()} ${n === 1 ? "area" : "areas"}`)
              .join(", ")} marked. Boxes show where to look, not exact sizes.`}
      </p>
    </div>
  );
}

function Unsuccessful({
  title,
  detail,
  action,
  onAction,
  tone = "alert",
}: {
  title: string;
  detail: string;
  action: string;
  onAction: () => void;
  tone?: "alert" | "muted";
}) {
  return (
    <div
      role="alert"
      className={cx(
        "flex items-start gap-3 rounded-2xl border p-3.5",
        tone === "alert"
          ? "animate-shake border-primary/30 bg-primary-soft"
          : "animate-fade border-border bg-surface-muted",
      )}
    >
      <span className={cx("mt-0.5 shrink-0", tone === "alert" ? "text-primary" : "text-muted")}>
        <AlertIcon className="size-5" />
      </span>
      <div className="text-sm">
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 text-muted">{detail}</p>
        <button
          type="button"
          onClick={onAction}
          className="mt-2 font-medium text-primary underline-offset-4 hover:underline"
        >
          {action}
        </button>
      </div>
    </div>
  );
}

function BoxIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
      <rect x="8.5" y="8.5" width="7" height="7" rx="1" />
    </svg>
  );
}
