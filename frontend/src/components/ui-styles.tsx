/**
 * The presentation primitives that need no JavaScript.
 *
 * Split out of `ui.tsx` for one measured reason: that file is `"use client"`
 * and imports Motion, so *any* import from it — including `iconButtonClass`,
 * which is a string — pulled ~149 KB of animation runtime into the bundle.
 * The root layout imported exactly that string, which is why every route in
 * the app, `/about` included, shipped Motion whether or not it animated.
 *
 * Nothing here is a Client Component, so a server page can use these and pay
 * nothing. Anything that actually animates stays in `ui.tsx`, which re-exports
 * this module so existing imports keep working.
 */
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import type { ComplaintStatus } from "@/lib/api";
import { STATUS_LABELS } from "@/lib/format";

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

const BUTTON_BASE =
  "inline-flex items-center justify-center gap-2 rounded-xl font-medium " +
  "transition-all duration-200 " +
  // The hover lift and tap squash used to be a Motion `whileHover`/`whileTap`
  // pair, which meant every screen with a button downloaded the animation
  // runtime. Two transform utilities do the same thing for nothing, and the
  // global `prefers-reduced-motion` rule in globals.css already collapses
  // these durations to ~0 — the same guarantee `useReducedMotion()` gave.
  "hover:-translate-y-px hover:scale-[1.01] active:scale-[0.98] " +
  "disabled:pointer-events-none disabled:opacity-50";

const BUTTON_VARIANTS = {
  primary:
    "bg-primary text-primary-contrast shadow-sm hover:bg-primary-hover hover:shadow-md",
  secondary:
    "border border-border bg-surface text-foreground hover:bg-surface-muted",
  ghost: "text-muted hover:bg-surface-muted hover:text-foreground",
} as const;

const BUTTON_SIZES = {
  sm: "h-9 px-3.5 text-sm",
  md: "h-11 px-5 text-[0.95rem]",
  lg: "h-14 px-6 text-base",
} as const;

export type ButtonStyleProps = {
  variant?: keyof typeof BUTTON_VARIANTS;
  size?: keyof typeof BUTTON_SIZES;
};

export function buttonClass({
  variant = "primary",
  size = "md",
}: ButtonStyleProps = {}) {
  return cx(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size]);
}

export function Button({
  variant,
  size,
  className,
  ...props
}: ComponentProps<"button"> & ButtonStyleProps) {
  return <button className={cx(buttonClass({ variant, size }), className)} {...props} />;
}

/**
 * A link that looks and behaves like a button.
 *
 * No wrapper element: the styles go straight on the `<Link>`. The previous
 * version nested it inside an animated `<motion.span>` and had to re-derive
 * the wrapper's own layout by string-matching `w-full` / `flex-1` out of
 * `className` — a trick that silently missed any width utility nobody had
 * thought to add to the list. With the animation in CSS there is no wrapper
 * to keep in sync, so whatever the caller passes simply applies.
 */
export function ButtonLink({
  variant,
  size,
  className,
  ...props
}: ComponentProps<typeof Link> & ButtonStyleProps) {
  return <Link className={cx(buttonClass({ variant, size }), className)} {...props} />;
}

/**
 * Square icon control. Shared by the header's theme and profile buttons so a
 * `<button>` and a `<Link>` sitting next to each other are pixel-identical.
 */
export const iconButtonClass =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-lg " +
  "text-muted transition-all duration-200 active:scale-95 " +
  "hover:bg-surface-muted hover:text-foreground sm:size-10";

export function Card({
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      className={cx(
        "rounded-2xl border border-border bg-surface shadow-[var(--shadow-card)]",
        className,
      )}
      {...props}
    />
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  className?: string;
}) {
  return (
    <div className={cx("max-w-3xl", className)}>
      {eyebrow && (
        <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted sm:text-[0.8rem]">
          <span className="size-1.5 rounded-full bg-primary" aria-hidden />
          {eyebrow}
        </p>
      )}
      <h2 className="mt-3 text-balance text-2xl font-semibold leading-tight tracking-tight sm:text-3xl lg:text-4xl">
        {title}
      </h2>
      {description && (
        <p className="mt-2 text-pretty text-sm leading-relaxed text-muted sm:text-base">
          {description}
        </p>
      )}
    </div>
  );
}

const STATUS_STYLES: Record<ComplaintStatus, string> = {
  REPORTED: "bg-reported/12 text-reported ring-reported/25",
  IN_PROGRESS: "bg-in-progress/12 text-in-progress ring-in-progress/25",
  RESOLVED: "bg-resolved/12 text-resolved ring-resolved/25",
};

export function StatusPill({
  status,
  className,
}: {
  status: ComplaintStatus;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset",
        STATUS_STYLES[status],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {STATUS_LABELS[status]}
    </span>
  );
}

/** Inline form error, announced to screen readers as it appears. */
export function FieldError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-1.5 text-sm text-primary">
      {children}
    </p>
  );
}

export function Label({
  children,
  htmlFor,
  hint,
}: {
  children: ReactNode;
  htmlFor: string;
  hint?: string;
}) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline gap-2">
      <span className="text-sm font-medium">{children}</span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[0.95rem] " +
  "transition-colors duration-150 placeholder:text-muted/70 " +
  "focus:border-primary focus:outline-none focus:ring-4 focus:ring-[var(--ring)] " +
  "aria-[invalid=true]:border-primary";

export function Spinner({ className }: { className?: string }) {
  return (
    <svg
      className={cx("size-4 animate-spin", className)}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="3"
        className="opacity-25"
      />
      <path
        d="M12 2a10 10 0 0 1 10 10"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton rounded-lg", className)} />;
}

/**
 * Empty states carry real weight here: with no seeded data the app is empty
 * until citizens use it, so these are a primary screen, not a fallback.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="animate-fade flex flex-col items-center px-6 py-14 text-center">
      {icon && (
        <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
        {description}
      </p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
