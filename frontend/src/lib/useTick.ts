"use client";

import { useSyncExternalStore } from "react";

/**
 * A shared once-a-minute tick for relative timestamps.
 *
 * Returns `null` on the server and during hydration, then a counter on the
 * client. That's the point: "7h ago" can't be rendered on the server without a
 * hydration mismatch, and `useSyncExternalStore`'s server snapshot is the
 * supported way to express "this value only exists in the browser".
 *
 * One interval is shared by every subscriber rather than one per card.
 */
const INTERVAL_MS = 60_000;

let tick = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  if (timer === null) {
    timer = setInterval(() => {
      tick += 1;
      for (const listener of listeners) listener();
    }, INTERVAL_MS);
  }
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

export function useTick(): number | null {
  return useSyncExternalStore(
    subscribe,
    () => tick,
    () => null,
  );
}
