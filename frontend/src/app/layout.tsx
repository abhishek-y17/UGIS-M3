import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";

import { BottomNav, TopNav } from "@/components/SiteNav";
import { ThemeToggle } from "@/components/ThemeToggle";
import { UserIcon } from "@/components/icons";
import { iconButtonClass } from "@/components/ui";
import { AuthProvider } from "@/lib/auth";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "UGIS — Report civic issues in Bangalore",
    template: "%s · UGIS",
  },
  description:
    "Photograph a pothole, garbage pile, or broken street light, submit it with your location, and track it to resolution.",
  applicationName: "UGIS",
  appleWebApp: { capable: true, title: "UGIS", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafaf9" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0a09" },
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
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      // The inline script below sets data-theme before paint; React must not
      // treat that as a hydration mismatch.
      suppressHydrationWarning
    >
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
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <AuthProvider>
          <header className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur-md">
            <nav
              aria-label="Site"
              className="container-page flex h-14 items-center justify-between sm:h-16"
            >
              <Link
                href="/"
                className="flex items-center gap-2.5 font-semibold tracking-tight transition-opacity hover:opacity-80"
              >
                <span
                  className="flex size-7 items-center justify-center rounded-lg bg-primary text-[0.7rem] font-bold text-primary-contrast sm:size-8 sm:text-xs"
                  aria-hidden
                >
                  U
                </span>
                <span className="sm:text-lg">UGIS</span>
              </Link>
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
              <p>
                UGIS — citizen-led civic reporting for Bangalore. Built with
                OpenStreetMap data.
              </p>
            </div>
          </footer>

          <BottomNav />
        </AuthProvider>
      </body>
    </html>
  );
}
