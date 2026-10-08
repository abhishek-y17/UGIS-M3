"use client";

import { toggleTheme, useResolvedTheme } from "@/lib/theme";
import { MoonIcon, SunIcon } from "./icons";
import { cx, iconButtonClass } from "./ui-styles";

/**
 * One button, two themes.
 *
 * Which icon shows is decided in CSS (`.theme-icon` in globals.css) off the
 * same media-query / `data-theme` pair the colours use, so the right one is
 * painted on the very first frame — React only learns the theme after
 * hydration, and a JS-driven icon would flash the wrong one.
 *
 * The app still *boots* on the system setting: until this is clicked no
 * `data-theme` is set, so the OS decides and live OS changes follow.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useResolvedTheme();

  // Neutral until mount rather than claiming a direction that might be wrong
  // for a frame.
  const label =
    theme === null
      ? "Switch theme"
      : theme === "dark"
        ? "Switch to light theme"
        : "Switch to dark theme";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      data-testid="theme-toggle"
      className={cx(iconButtonClass, className)}
    >
      <span className="relative block size-5">
        <SunIcon className="theme-icon theme-icon-sun size-5" />
        <MoonIcon className="theme-icon theme-icon-moon size-5" />
      </span>
    </button>
  );
}
