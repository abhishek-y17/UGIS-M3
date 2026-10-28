"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";

import { CameraIcon, CrosshairIcon, MapIcon, SearchIcon, TrophyIcon } from "./icons";
import { cx } from "./ui-styles";

/**
 * Two distinct visual languages, deliberately kept apart:
 *
 * - **Filled orange** means *primary action*. Report is the thing the app
 *   exists for, so it is a filled button at every size, on every route.
 * - **An orange bar** — underlined on the desktop nav, sitting above the tab
 *   on the mobile bar — means *you are here*.
 *
 * Sharing one colour for both would make "the Report button is orange" and
 * "the current page is orange" indistinguishable, so the marker is a
 * different shape rather than a different hue. Report on the Report page gets
 * the bar *as well as* its fill: still obviously the CTA, and now also
 * obviously current.
 */
type NavItem = {
  href: string;
  label: string;
  icon: typeof MapIcon;
  /** Renders filled — the app's primary action, not a state. */
  cta?: boolean;
};

/** Every route link except the primary action, in reading order. */
const TABS: NavItem[] = [
  { href: "/map", label: "Map", icon: MapIcon },
  { href: "/outcomes", label: "Outcomes", icon: CrosshairIcon },
  { href: "/leaderboard", label: "Leaderboard", icon: TrophyIcon },
  { href: "/track", label: "Track", icon: SearchIcon },
];

const REPORT: NavItem = { href: "/report", label: "Report", icon: CameraIcon, cta: true };

/** Desktop order: unchanged by the mobile layout below. */
const ITEMS: NavItem[] = [...TABS, REPORT];

/**
 * Mobile bottom bar only, four equal grid columns: Leaderboard, Map, Report,
 * Track — Map and Track flank Report directly, Leaderboard sits on the
 * outer edge. Profile stays desktop-header-only, on purpose: it's an
 * account-level control, not a navigation destination, which is the same
 * reason it sits on the far side of a divider from `TopNav` up there too.
 */
const MOBILE_TABS: NavItem[] = [
  { href: "/leaderboard", label: "Leaderboard", icon: TrophyIcon },
  { href: "/map", label: "Map", icon: MapIcon },
  { href: "/track", label: "Track", icon: SearchIcon },
];

/**
 * `/track/BLR-XXXXXX` should light up Track, and `/report/submitted/...`
 * should light up Report — a detail page still belongs to its section.
 */
function useActiveHref() {
  const pathname = usePathname();
  return (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);
}

export function BrandLink() {
  const pathname = usePathname();

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (pathname !== "/") {
      return;
    }

    event.preventDefault();
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }

  return (
    <Link
      href="/"
      onClick={handleClick}
      className="flex items-center gap-2.5 font-semibold tracking-tight transition-opacity hover:opacity-80"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/ugis-mark.svg"
        alt=""
        width={32}
        height={32}
        className="size-7 sm:size-8"
      />
      <span className="sm:text-lg">UGIS</span>
    </Link>
  );
}

/** Desktop: inline links with an underline under the current one. */
export function TopNav() {
  const isActive = useActiveHref();

  return (
    <div className="hidden items-center gap-1 sm:flex sm:gap-1.5">
      {ITEMS.map(({ href, label, cta }) => {
        const active = isActive(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "relative rounded-lg px-3 py-2 text-sm transition-colors sm:text-[0.95rem]",
              cta
                ? "bg-primary font-medium text-primary-contrast hover:bg-primary-hover sm:px-4"
                : active
                  ? "font-medium text-primary"
                  : "text-muted hover:bg-surface-muted hover:text-foreground",
            )}
          >
            {label}
            {active && (
              <span
                // Outside the button's rounded fill so it reads as a marker on
                // the nav rather than as part of the CTA itself.
                className="animate-marker absolute inset-x-2 -bottom-[7px] h-[3px] rounded-full bg-primary"
                aria-hidden
              />
            )}
          </Link>
        );
      })}
    </div>
  );
}

/**
 * Mobile: a bottom tab bar rather than a squeezed top row.
 *
 * Four equal grid columns — Leaderboard, Map, Report, Track. Report sits
 * directly between Map and Track, its two closest, highest-priority
 * neighbours for a thumb; with only one destination left for the outer
 * edges (Leaderboard), the exact geometric midpoint of the bar isn't
 * achievable without an empty filler column, which would just trade one
 * kind of lopsidedness for another. Each tab's *own* column is still
 * centred by construction, which is what actually matters: a grid column's
 * horizontal bounds are fixed by its track, not computed from a shared
 * midpoint, so nothing can drift or overlap a neighbour the way the
 * earlier absolutely-positioned attempt did (see git history on this file
 * for that bug).
 */
export function BottomNav() {
  const isActive = useActiveHref();

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 sm:hidden">
      <div className="border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
        <ul className="grid grid-cols-4 items-center">
          <Tab {...MOBILE_TABS[0]} active={isActive(MOBILE_TABS[0].href)} />
          <Tab {...MOBILE_TABS[1]} active={isActive(MOBILE_TABS[1].href)} />
          <ReportTab active={isActive(REPORT.href)} />
          <Tab {...MOBILE_TABS[2]} active={isActive(MOBILE_TABS[2].href)} />
        </ul>
      </div>
    </nav>
  );
}

/** One plain bottom-bar cell — Leaderboard, Map, Track or Profile. */
function Tab({ href, label, icon: Icon, active }: NavItem & { active: boolean }) {
  return (
    <li className="flex justify-center">
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cx(
          // 56 px tall: comfortably past the 44 px minimum, with the whole
          // cell tappable rather than just the glyph.
          "relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[0.7rem] font-medium transition-colors",
          active ? "text-primary" : "text-muted",
        )}
      >
        {active && (
          <span
            className="animate-marker absolute inset-x-5 top-0 h-[3px] rounded-full bg-primary"
            aria-hidden
          />
        )}
        <Icon className="size-[22px]" />
        {label}
      </Link>
    </li>
  );
}

/**
 * The middle grid cell. Report is the app's primary action, so it gets a
 * larger filled circle rather than the plain glyph the other four tabs use —
 * prominence comes from colour, size and shadow, not from breaking out of
 * the grid the way the previous absolutely-positioned button did.
 */
function ReportTab({ active }: { active: boolean }) {
  return (
    <li className="flex justify-center">
      <Link
        href={REPORT.href}
        aria-current={active ? "page" : undefined}
        data-testid="bottom-nav-report"
        // `group` lets the circle below react to *this* link's focus state.
        // `report-fab` opts out of the site-wide focus outline — see
        // globals.css for why a Tailwind utility can't do that here.
        className="report-fab group flex min-h-14 w-full flex-col items-center justify-center gap-0.5 py-1.5"
      >
        <span
          className={cx(
            // 44 px — the accessibility minimum on its own, and already the
            // most prominent glyph on the bar next to the 22 px tab icons.
            "flex size-11 items-center justify-center rounded-full bg-primary text-primary-contrast",
            "shadow-[var(--shadow-lift)] transition-transform active:scale-95",
            // The fill is constant — Report is always the CTA, on every
            // route — so "you are here" needs a second signal, the same
            // split the desktop nav uses. A ring is that signal's shape once
            // the marker can no longer be a bar under a row.
            //
            // The keyboard-focus ring is the same shape for the same reason:
            // the site-wide rectangular outline is sized to the whole Link,
            // which stacks this circle *and* the label below it, and drew a
            // rectangle around both. A ring on the circle itself is
            // shaped by its own rounded-full, so it always renders as a
            // circle regardless of what the Link around it looks like.
            "group-focus-visible:ring-[3px] group-focus-visible:ring-primary group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-background",
            active && "ring-[3px] ring-primary ring-offset-2 ring-offset-background",
          )}
        >
          <REPORT.icon className="size-5" />
        </span>
        <span
          className={cx(
            "text-[0.7rem] font-medium",
            active ? "text-primary" : "text-muted",
          )}
        >
          {REPORT.label}
        </span>
      </Link>
    </li>
  );
}
