"use client";

import { useSyncExternalStore } from "react";

/**
 * Whether the visitor has asked for reduced motion.
 *
 * The same answer Motion's `useReducedMotion()` gives, without the library:
 * `PickerMap` imported it for this one boolean and paid ~28 kB of animation
 * runtime on the report screen for it. Everything else on that screen is CSS,
 * and `globals.css` already honours the preference globally — this hook exists
 * only for the handful of places that animate imperatively (a map recentre)
 * and so cannot be reached by a stylesheet.
 *
 * One shared media-query listener rather than one per caller, and `false` on
 * the server, matching `useTick`'s server-snapshot convention: the preference
 * is unknowable until there is a browser, and "animate" is the safe default
 * because the very first render happens before any animation is triggered.
 */
const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const list = window.matchMedia(QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

function getSnapshot() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia(QUERY).matches;
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
