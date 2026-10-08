"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { BackButton } from "@/components/BackButton";
import { DemoLoginButton } from "@/components/auth/DemoLoginButton";
import { InboxIcon, LockIcon, LogOutIcon, SearchIcon, ShieldIcon, UserIcon } from "@/components/icons";
import { MyActivity } from "@/components/MyActivity";
import { useAuth } from "@/lib/auth";
import { authHref } from "@/lib/authRedirect";
import { supabase } from "@/lib/supabase";
import { Button, ButtonLink, Card, Skeleton } from "@/components/ui-styles";

/**
 * The signed-in citizen's own account (Phase 7 — replaces the pre-auth
 * "accounts are on the way" placeholder). Logged out visitors get a
 * straightforward login CTA rather than a gate — viewing this page is
 * itself harmless, "doing" is what requires an account (see
 * docs/AuthDesign.md).
 *
 * <p>Loading and signed-out are single small cards, so that wrapper centers
 * them vertically — the same short-page treatment as `/login`. Signed-in adds
 * a variable-height activity list below the account card, so it switches to
 * plain top-anchored flow instead: centering a list that can run past the
 * fold would push its own top edge off-screen.
 */
export default function ProfilePage() {
  const { user, profile, error, loading } = useAuth();

  if (loading) {
    return (
      <div className="container-page flex max-w-xl flex-1 flex-col justify-center py-6 sm:py-10 lg:py-16">
        <BackButton fallback="/" />
        <Card className="mt-4 p-6 sm:p-8">
          <Skeleton className="mx-auto size-14 rounded-full" />
          <Skeleton className="mx-auto mt-4 h-7 w-40" />
          <Skeleton className="mx-auto mt-2 h-4 w-56" />
        </Card>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container-page flex max-w-xl flex-1 flex-col justify-center py-6 sm:py-10 lg:py-16">
        <BackButton fallback="/" />
        <SignedOut />
      </div>
    );
  }

  return (
    <div className="container-page max-w-xl py-6 sm:py-10 lg:py-14">
      <BackButton fallback="/" />
      {error && <ProfileError message="Couldn't load your profile. Check your connection and try again." />}
      <SignedIn
        name={profile?.name}
        username={profile?.username}
        email={profile?.email}
        role={profile?.role}
      />
      {!error && <MyActivity />}
    </div>
  );
}

function ProfileError({ message }: { message: string }) {
  return (
    <Card className="mt-4 border-danger/30 bg-danger-soft p-4 text-sm text-danger">
      {message}
    </Card>
  );
}

function SignedIn({
  name,
  username,
  email,
  role,
}: {
  name?: string;
  username?: string;
  email?: string;
  role?: "USER" | "ADMIN";
}) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    await supabase.auth.signOut();
    router.push("/");
  }

  return (
    <Card className="animate-rise mt-4 p-6 sm:p-8">
      <div
        className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary"
        aria-hidden
      >
        <UserIcon className="size-7" />
      </div>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
        {name ?? "Your account"}
      </h1>
      {username && <p className="mt-1 font-mono text-sm font-medium text-primary">@{username}</p>}
      {email && <p className="mt-1 text-sm text-muted">{email}</p>}

      {role === "ADMIN" && (
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-xs font-medium text-primary">
          <ShieldIcon className="size-3.5" />
          Admin
        </p>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <ButtonLink href="/report" className="w-full whitespace-nowrap px-4 sm:flex-1">
          <InboxIcon className="size-5" />
          Report an issue
        </ButtonLink>
        <ButtonLink href="/track" variant="secondary" className="w-full whitespace-nowrap px-4 sm:flex-1">
          <SearchIcon className="size-5" />
          Track a report
        </ButtonLink>
      </div>

      {role === "ADMIN" && (
        <div className="mt-3">
          <ButtonLink href="/admin/cleanups" variant="secondary" className="w-full sm:w-auto">
            <ShieldIcon className="size-5" />
            Cleanup verification queue
          </ButtonLink>
        </div>
      )}

      <div className="mt-6 border-t border-border pt-5">
        <Button type="button" variant="ghost" disabled={signingOut} onClick={handleSignOut}>
          <LogOutIcon className="size-4" />
          {signingOut ? "Logging out…" : "Log out"}
        </Button>
      </div>
    </Card>
  );
}

function SignedOut() {
  return (
    <Card
      className="animate-rise mt-4 p-6 text-center sm:p-8"
      style={{ animationDelay: "0.04s" }}
    >
      <div
        className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary"
        aria-hidden
      >
        <LockIcon className="size-7" />
      </div>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
        You&rsquo;re not logged in
      </h1>
      <p className="mx-auto mt-2 max-w-sm leading-relaxed text-pretty text-muted">
        Log in to submit a report, accept a cleanup, and see your points on the leaderboard.
      </p>

      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <ButtonLink href={authHref("/login", "/profile")}>Log in</ButtonLink>
        <ButtonLink href={authHref("/signup", "/profile")} variant="secondary">
          Sign up
        </ButtonLink>
      </div>

      <div className="my-5 flex items-center gap-3" aria-hidden>
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs text-muted">or</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <div className="mx-auto max-w-xs">
        <DemoLoginButton next="/profile" />
      </div>

      <p className="mx-auto mt-6 max-w-sm text-sm leading-relaxed text-muted">
        Browsing the map, hotspots, and leaderboard never requires an account.
      </p>
    </Card>
  );
}
