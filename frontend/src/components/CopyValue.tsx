"use client";

import { useEffect, useState } from "react";

import { CheckIcon, CopyIcon } from "./icons";

/** A monospace value with a one-tap copy button. */
export function CopyValue({ value }: { value: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state !== "copied") return;
    const id = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(id);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="flex shrink-0 items-center gap-2 rounded-xl border border-border bg-surface p-1 pl-3">
      <code className="select-all font-mono text-sm">{value}</code>
      <button
        type="button"
        onClick={copy}
        aria-label={`Copy ${value}`}
        className="flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-surface-muted active:scale-95"
      >
        {state === "copied" ? (
          <CheckIcon className="size-4 text-resolved" />
        ) : (
          <CopyIcon className="size-4" />
        )}
      </button>
    </div>
  );
}
