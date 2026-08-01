import type { Metadata } from "next";

import { BackButton } from "@/components/BackButton";
import { InboxIcon, SearchIcon, UserIcon } from "@/components/icons";
import { ButtonLink, Card } from "@/components/ui";

export const metadata: Metadata = {
  title: "Profile",
  description:
    "Your UGIS account — sign in to keep your reports, points, and history in one place.",
};

/**
 * Accounts land in Phase 6 (sign-in, points, report history). Until then this
 * page says so plainly and points at the things that do work, rather than
 * showing a mocked-up profile — the app has no seed data anywhere, and a fake
 * one here would be the only lie in it.
 */
export default function ProfilePage() {
  return (
    <div className="container-page flex max-w-xl flex-1 flex-col py-6 sm:py-10 lg:justify-center lg:py-16">
      <BackButton fallback="/" />

      <Card
        className="animate-rise mt-4 p-6 text-center sm:p-8"
        style={{ animationDelay: "0.04s" }}
      >
        <div
          className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary"
          aria-hidden
        >
          <UserIcon className="size-7" />
        </div>

        <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
          Accounts are on the way
        </h1>
        <p className="mx-auto mt-2 max-w-sm leading-relaxed text-pretty text-muted">
          Signing in will keep every report you file in one place, along with
          the points you earn for them. It isn&rsquo;t built yet.
        </p>

        <p className="mt-6 text-sm text-muted">
          Reporting works without an account today — hold on to the tracking
          code you get, and it will follow your report all the way through.
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <ButtonLink href="/report">
            <InboxIcon className="size-5" />
            Report an issue
          </ButtonLink>
          <ButtonLink href="/track" variant="secondary">
            <SearchIcon className="size-5" />
            Track a report
          </ButtonLink>
        </div>
      </Card>
    </div>
  );
}
