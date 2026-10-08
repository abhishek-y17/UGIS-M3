"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { isPlausibleTrackingId, normaliseTrackingId } from "@/lib/format";
import { SearchIcon } from "./icons";
import { Button, FieldError, Spinner, cx, inputClass } from "./ui-styles";

/**
 * Tracking-code lookup (roadmap 1.5.1).
 *
 * Validates the shape client-side before navigating, so an obvious typo gives
 * instant feedback instead of a round trip to a 404 page.
 */
export function TrackLookup({ autoFocus }: { autoFocus?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [navigating, setNavigating] = useState(false);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (navigating) return;

    const normalised = normaliseTrackingId(value);
    if (!normalised) {
      setError("Enter the code from your report.");
      return;
    }
    if (!isPlausibleTrackingId(normalised)) {
      setError("That doesn't look like a UGIS-M3 code. They look like BLR-7F3K2Q.");
      return;
    }

    setError(null);
    setNavigating(true);
    router.push(`/track/${normalised}`);
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted">
            <SearchIcon className="size-4" />
          </span>
          <input
            type="text"
            value={value}
            autoFocus={autoFocus}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Tracking code"
            aria-invalid={Boolean(error)}
            placeholder="BLR-7F3K2Q"
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            className={cx(inputClass, "pl-10 font-mono uppercase")}
          />
        </div>
        <Button type="submit" size="md" disabled={navigating} className="sm:px-7">
          {navigating && <Spinner />}
          Track
        </Button>
      </div>
      <FieldError>{error}</FieldError>
    </form>
  );
}
