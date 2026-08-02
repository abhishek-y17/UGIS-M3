"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { CameraIcon, MapIcon, SearchIcon } from "./icons";
import { cx } from "./ui";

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

const ITEMS: NavItem[] = [
  { href: "/map", label: "Map", icon: MapIcon },
  { href: "/track", label: "Track", icon: SearchIcon },
  { href: "/report", label: "Report", icon: CameraIcon, cta: true },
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
                className="absolute inset-x-2 -bottom-[7px] h-[3px] rounded-full bg-primary"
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
 * Three items, the theme toggle and the profile link do not fit across ~380 px
 * at a tappable size, and shrinking them to fit is the one thing worth
 * avoiding — these are the app's main routes and they are used one-handed,
 * outdoors, often in a hurry. The top bar keeps the identity and the
 * account-level controls; navigation moves to where a thumb actually reaches.
 */
export function BottomNav() {
  const isActive = useActiveHref();

  return (
    <nav
      aria-label="Main"
      className={cx(
        "fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 backdrop-blur-md sm:hidden",
        // Clears the home indicator on a notched phone.
        "pb-[env(safe-area-inset-bottom)]",
      )}
    >
      <ul className="flex items-stretch justify-around">
        {ITEMS.map(({ href, label, icon: Icon, cta }) => {
          const active = isActive(href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  // 56 px tall: comfortably past the 44 px minimum, with the
                  // whole cell tappable rather than just the glyph.
                  "relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-2 py-1.5 text-[0.7rem] font-medium transition-colors",
                  !cta && (active ? "text-primary" : "text-muted"),
                )}
              >
                {active && (
                  <span
                    className="absolute inset-x-5 top-0 h-[3px] rounded-full bg-primary"
                    aria-hidden
                  />
                )}
                {cta ? (
                  <span className="flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-primary-contrast">
                    <Icon className="size-[18px]" />
                    {label}
                  </span>
                ) : (
                  <>
                    <Icon className="size-[22px]" />
                    {label}
                  </>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
