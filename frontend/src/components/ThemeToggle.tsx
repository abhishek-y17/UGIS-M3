"use client";

import { setTheme, useThemeChoice, type ThemeChoice } from "@/lib/theme";
import { ContrastIcon, MoonIcon, SunIcon } from "./icons";
import { cx } from "./ui";

const OPTIONS: { value: ThemeChoice; label: string; icon: typeof SunIcon }[] = [
  { value: "system", label: "System", icon: ContrastIcon },
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
];

/**
 * Three-way theme control: System (the default), Light, Dark.
 *
 * A plain light/dark switch can't express "follow my device", which is the
 * behaviour most people expect and the one the app boots with.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const choice = useThemeChoice();

  return (
    <div
      role="radiogroup"
      aria-label="Colour theme"
      className={cx(
        "inline-flex items-center gap-0.5 rounded-full border border-border bg-surface p-1",
        className,
      )}
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        // `choice` is null until mount; nothing is marked active until then so
        // the server and client render identically.
        const active = choice === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            title={label}
            onClick={() => setTheme(value)}
            className={cx(
              "flex size-8 items-center justify-center rounded-full transition-all duration-200 active:scale-95",
              active
                ? "bg-primary text-primary-contrast"
                : "text-muted hover:bg-surface-muted hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
          </button>
        );
      })}
    </div>
  );
}
