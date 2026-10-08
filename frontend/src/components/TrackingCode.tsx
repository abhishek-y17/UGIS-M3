"use client";

import { useEffect, useState } from "react";

import { CheckIcon, CopyIcon } from "./icons";
import { cx } from "./ui-styles";

type CopyState = "idle" | "copied" | "failed";

/**
 * The tracking code, presented as the single most important thing on the
 * screen (roadmap 1.4.6) and copyable in one tap.
 *
 * Clipboard availability is discovered by trying, not by feature-detecting up
 * front — `navigator.clipboard` is undefined on insecure origins, and probing
 * for it during render would differ between server and client.
 */
export function TrackingCode({ trackingId }: { trackingId: string }) {
  const [copyState, setCopyState] = useState<CopyState>("idle");

  // Only ever sets state from a timer callback, never synchronously.
  useEffect(() => {
    if (copyState !== "copied") return;
    const id = setTimeout(() => setCopyState("idle"), 2000);
    return () => clearTimeout(id);
  }, [copyState]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(trackingId);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <p
        className="select-all font-mono text-3xl font-semibold tracking-[0.12em] sm:text-4xl"
        aria-label={`Tracking code ${trackingId.split("").join(" ")}`}
      >
        {trackingId}
      </p>

      {copyState === "failed" ? (
        <p className="text-xs text-muted">
          Select the code above to copy it.
        </p>
      ) : (
        <button
          type="button"
          onClick={copy}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5",
            "text-xs font-medium transition-all duration-200 hover:bg-surface-muted active:scale-[0.97]",
          )}
        >
          {copyState === "copied" ? (
            <>
              <CheckIcon className="size-3.5 text-resolved" />
              Copied
            </>
          ) : (
            <>
              <CopyIcon className="size-3.5" />
              Copy code
            </>
          )}
        </button>
      )}
    </div>
  );
}
