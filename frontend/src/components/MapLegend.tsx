"use client";

import { useState } from "react";

import { ISSUE_LABELS } from "@/lib/format";
import {
  ALL_ISSUE_TYPES,
  ISSUE_ICON_PATHS,
  ISSUE_STYLES,
} from "@/lib/issueStyle";
import { cx } from "./ui-styles";

/**
 * Key to the pin colours and icons.
 *
 * Renders from the same {@link ISSUE_STYLES} table the map layers are built
 * from, so a legend entry cannot disagree with the pin it describes.
 *
 * Collapsible, and collapsed by default on a phone: on a 52vh map a fixed
 * six-row card covers a real share of the city.
 */
export function MapLegend({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);

  return (
    <div
      data-testid="map-legend"
      className={cx(
        "rounded-xl border border-border bg-surface/95 shadow-[var(--shadow-lift)] backdrop-blur-sm",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-surface-muted"
      >
        <span className="flex gap-1" aria-hidden>
          {/* The four primaries, as a swatch strip — readable while collapsed. */}
          {ALL_ISSUE_TYPES.slice(0, 4).map((type) => (
            <span
              key={type}
              className="size-2.5 rounded-full ring-1 ring-inset ring-black/10"
              style={{ background: ISSUE_STYLES[type].color }}
            />
          ))}
        </span>
        Issue types
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={cx(
            "ml-auto size-3.5 text-muted transition-transform duration-200",
            open && "rotate-180",
          )}
          aria-hidden
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <ul className="animate-fade border-t border-border px-3 py-2">
          {ALL_ISSUE_TYPES.map((type) => {
            const { color, icon } = ISSUE_STYLES[type];
            return (
              <li key={type} className="flex items-center gap-2.5 py-1">
                <span
                  className="flex size-5 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ring-black/10"
                  style={{ background: color }}
                  aria-hidden
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={2.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="size-3"
                    dangerouslySetInnerHTML={{
                      __html: ISSUE_ICON_PATHS[icon] ?? "",
                    }}
                  />
                </span>
                <span className="text-xs text-muted">{ISSUE_LABELS[type]}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
