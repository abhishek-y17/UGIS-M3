"use client";

import { useSyncExternalStore } from "react";

export type ThemeChoice = "system" | "light" | "dark";

export const THEME_STORAGE_KEY = "ugis-theme";

/**
 * Applied before first paint by an inline script in the root layout, so the
 * page never flashes the wrong theme. Kept as a string constant here so the
 * script and this module can't drift apart.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');if(t==='light'||t==='dark'){document.documentElement.setAttribute('data-theme',t);}}catch(e){}})();`;

const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // The OS setting can change while the page is open; when the user is on
  // "system" that should take effect immediately.
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", onChange);
  return () => {
    listeners.delete(onChange);
    media.removeEventListener("change", onChange);
  };
}

function getSnapshot(): ThemeChoice {
  const attr = document.documentElement.getAttribute("data-theme");
  return attr === "light" || attr === "dark" ? attr : "system";
}

/** Null during SSR and hydration — the choice only exists in the browser. */
function getServerSnapshot(): ThemeChoice | null {
  return null;
}

export function useThemeChoice(): ThemeChoice | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** What is on screen right now — null until mount, like `useThemeChoice`. */
export function useResolvedTheme(): "light" | "dark" | null {
  const choice = useThemeChoice();
  return choice === null ? null : resolveTheme(choice);
}

export function setTheme(choice: ThemeChoice) {
  const root = document.documentElement;
  root.classList.add("theme-switching");

  if (choice === "system") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", choice);
  }

  void root.offsetHeight;

  try {
    if (choice === "system") {
      localStorage.removeItem(THEME_STORAGE_KEY);
    } else {
      localStorage.setItem(THEME_STORAGE_KEY, choice);
    }
  } catch {
    // Private browsing or blocked storage — the theme still applies for this
    // page view, it just won't be remembered.
  }
  notify();

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      root.classList.remove("theme-switching");
    });
  });
}

/**
 * Flip light ↔ dark.
 *
 * Reads the current theme from the DOM at click time rather than from a
 * rendered prop, so it is correct even if the click lands before hydration —
 * and so "system" resolves to whatever the user is actually looking at.
 */
export function toggleTheme() {
  setTheme(resolveTheme(getSnapshot()) === "dark" ? "light" : "dark");
}

/** What the user actually sees right now, resolving "system". */
export function resolveTheme(choice: ThemeChoice): "light" | "dark" {
  if (choice !== "system") return choice;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}
