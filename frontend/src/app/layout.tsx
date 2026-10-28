import type { Metadata, Viewport } from "next";
import Link from "next/link";

import { InlineScript } from "@/components/InlineScript";
import { BottomNav, BrandLink, TopNav } from "@/components/SiteNav";
import { ThemeToggle } from "@/components/ThemeToggle";
import { UserIcon } from "@/components/icons";
import { iconButtonClass } from "@/components/ui-styles";
import { AuthProvider } from "@/lib/auth";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "UGIS — Report civic issues in Bengaluru",
    template: "%s · UGIS",
  },
  description:
    "Photograph a pothole, garbage pile, or sewage overflow, submit it with your location, and track it to resolution.",
  applicationName: "UGIS",
  icons: {
    icon: [{ url: "/ugis-mark.svg", type: "image/svg+xml" }],
    apple: [{ url: "/ugis-mark.svg" }],
  },
  appleWebApp: { capable: true, title: "UGIS", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf8f5" },
    { media: "(prefers-color-scheme: dark)", color: "#100e0c" },
  ],
  width: "device-width",
  initialScale: 1,
  // Zoom stays enabled — disabling it is an accessibility failure.
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
      // The inline script below sets data-theme before paint; React must not
      // treat that as a hydration mismatch.
      suppressHydrationWarning
    >
      <head>
        <InlineScript html={THEME_INIT_SCRIPT} />
      </head>
      <body
        className={
          "flex min-h-full flex-col bg-background text-foreground " +
          // Clears the fixed mobile tab bar. Report's cell is the tallest —
          // a 44px circle plus label — so the bar's height (and this
          // padding) is sized off that cell, not the plainer 56px tabs
          // either side of it.
          "pb-[calc(4.75rem+env(safe-area-inset-bottom))] sm:pb-0"
        }
        // Browser extensions write their own attributes onto <body> before
        // React hydrates — Grammarly adds `data-gr-ext-installed` and
        // `data-new-gr-c-s-check-loaded`, password managers do similar. React
        // sees attributes the server never sent and reports a mismatch the
        // page cannot cause and cannot fix.
        //
        // This suppresses only <body>'s *own* attributes and text, not its
        // descendants, so every component below is still fully checked. The
        // className here is a constant, so there is no real mismatch left to
        // hide. Verified: a clean browser reports zero hydration problems on
        // every route, with `class` as the only attribute on <body>.
        suppressHydrationWarning
      >
        {/*
          Runs before the rest of the body paints, so a user who chose Light
          never sees a flash of dark (or the reverse). Must stay inline and
          synchronous — next/script defers, which would reintroduce the flash.
        */}
        <div aria-hidden className="app-backdrop">
          <span className="app-glow" />
          <span className="app-grid" />
        </div>

        <AuthProvider>
          <header className="sticky top-0 z-30 border-b border-border/70 bg-background/70 backdrop-blur-xl backdrop-saturate-150">
            <nav
              aria-label="Site"
              className="container-page flex h-14 items-center justify-between sm:h-16"
            >
              <BrandLink />
              <div className="flex items-center gap-1 sm:gap-1.5">
                <TopNav />

                {/* Separates navigation from the account-level controls. */}
                <span
                  className="mx-1 hidden h-6 w-px bg-border sm:block"
                  aria-hidden
                />

                <ThemeToggle />
                <Link
                  href="/profile"
                  aria-label="Profile"
                  title="Profile"
                  className={iconButtonClass}
                >
                  <UserIcon className="size-5" />
                </Link>
              </div>
            </nav>
          </header>

          <main className="flex flex-1 flex-col">{children}</main>

          <footer className="border-t border-border">
            <div className="container-page py-6 text-center text-xs text-muted">
              <nav
                aria-label="Footer"
                className="mb-3 flex flex-wrap justify-center gap-x-4 gap-y-2 font-medium"
              >
                <Link href="/about" className="hover:text-foreground">
                  About
                </Link>
                <Link href="/faq" className="hover:text-foreground">
                  FAQ
                </Link>
                <Link href="/roadmap" className="hover:text-foreground">
                  Roadmap
                </Link>
              </nav>
              <p>
                UGIS — Report. Route. Resolve. Citizen-led civic reporting,
                starting with Bengaluru. Built with OpenStreetMap data.
              </p>
              <p className="mt-1.5">
                UGIS - final year project. Not affiliated with or endorsed
                by any government body. All data is synthetic, for
                demonstration.
              </p>
            </div>
          </footer>

          <BottomNav />
        </AuthProvider>
      </body>
    </html>
  );
}
