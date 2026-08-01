import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";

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
      <body className="flex min-h-full flex-col bg-background text-foreground">
        {/*
          Runs before the rest of the body paints, so a user who chose Light
          never sees a flash of dark (or the reverse). Must stay inline and
          synchronous — next/script defers, which would reintroduce the flash.
        */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <header className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur-md">
          <nav className="container-page flex h-14 items-center justify-between sm:h-16">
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
            <div className="flex items-center gap-1 sm:gap-2">
              <Link
                href="/map"
                className="rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-surface-muted hover:text-foreground sm:text-[0.95rem]"
              >
                Map
              </Link>
              <Link
                href="/track"
                className="rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-surface-muted hover:text-foreground sm:text-[0.95rem]"
              >
                Track
              </Link>
              <Link
                href="/report"
                className="rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-contrast transition-colors hover:bg-primary-hover sm:px-4 sm:text-[0.95rem]"
              >
                Report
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
      </body>
    </html>
  );
}
