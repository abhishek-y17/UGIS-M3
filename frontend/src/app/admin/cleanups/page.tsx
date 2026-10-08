"use client";

import { useCallback, useEffect, useState } from "react";

import {
  fetchPendingCleanups,
  rejectCleanup,
  verifyCleanup,
  type AdminCleanupSummary,
} from "@/lib/admin";
import { useAuth } from "@/lib/auth";
import { authHref } from "@/lib/authRedirect";
import { formatDateTime } from "@/lib/format";
import { Button, ButtonLink, Card, EmptyState, Skeleton, Spinner } from "@/components/ui-styles";
import { CheckIcon, InboxIcon, LockIcon } from "@/components/icons";

/**
 * Manual verification queue (roadmap Phase 5, Phase 7 auth). Not linked from
 * the site nav for anyone but a logged-in admin (see profile page) - a
 * logged-out or non-admin visitor gets a plain "not for you" screen rather
 * than a login prompt disguised as an error, since the backend's own 401/403
 * already do the real gating.
 */
export default function AdminCleanupsPage() {
  const { user, profile, loading: authLoading } = useAuth();

  if (authLoading) {
    return (
      <div className="container-page max-w-3xl py-6 sm:py-10">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="mt-4 h-24 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container-page flex max-w-md flex-1 flex-col justify-center py-10">
        <Card className="p-6 text-center sm:p-8">
          <div
            className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary"
            aria-hidden
          >
            <LockIcon className="size-6" />
          </div>
          <h1 className="mt-4 text-xl font-semibold">Admin sign-in required</h1>
          <p className="mt-2 text-sm text-muted">
            This page is only for verified administrator accounts.
          </p>
          <ButtonLink
            href={authHref("/login", "/admin/cleanups")}
            className="mt-5"
          >
            Log in
          </ButtonLink>
        </Card>
      </div>
    );
  }

  if (profile?.role !== "ADMIN") {
    return (
      <div className="container-page flex max-w-md flex-1 flex-col justify-center py-10">
        <Card className="p-6 text-center sm:p-8">
          <h1 className="text-xl font-semibold">Not authorized</h1>
          <p className="mt-2 text-sm text-muted">
            Your account doesn&rsquo;t have admin access.
          </p>
        </Card>
      </div>
    );
  }

  return <PendingQueue />;
}

function PendingQueue() {
  const [items, setItems] = useState<AdminCleanupSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingOn, setActingOn] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await fetchPendingCleanups();
      setItems(page.items);
    } catch {
      setItems(null);
      setError("Could not load the queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function act(cleanupId: string, action: "verify" | "reject") {
    setActingOn(cleanupId);
    try {
      const fn = action === "verify" ? verifyCleanup : rejectCleanup;
      await fn(cleanupId);
      setItems((prev) => prev?.filter((c) => c.cleanupId !== cleanupId) ?? null);
    } catch {
      setError(`Could not ${action} that cleanup. Try again.`);
    } finally {
      setActingOn(null);
    }
  }

  return (
    <div className="container-page max-w-3xl py-6 sm:py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Cleanup verification</h1>
      <p className="mt-1.5 text-sm text-muted">
        Review submitted cleanup proof against the original report before points are awarded.
      </p>

      {loading && (
        <div className="mt-6 space-y-4">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-primary">
          {error}
        </p>
      )}

      {!loading && items && items.length === 0 && (
        <div className="mt-8">
          <EmptyState
            icon={<InboxIcon className="size-6" />}
            title="Nothing pending"
            description="No cleanups are waiting for review right now."
          />
        </div>
      )}

      {!loading && items && items.length > 0 && (
        <ul className="stagger mt-6 space-y-4">
          {items.map((c) => (
            <li key={c.cleanupId}>
              <Card className="p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-mono text-sm font-semibold tracking-wide">
                    {c.complaintTrackingId}
                  </p>
                  {c.submittedAt && (
                    <p className="text-xs text-muted">Submitted {formatDateTime(c.submittedAt)}</p>
                  )}
                </div>
                <p className="mt-2 text-sm leading-relaxed">{c.complaintDescription}</p>

                <div className="mt-3 text-sm text-muted">
                  <p>
                    Owner: <span className="text-foreground">{c.ownerName}</span> ({c.ownerEmail})
                  </p>
                  {c.plannedAt && <p>Planned for {formatDateTime(c.plannedAt)}</p>}
                  {(c.participantNames || c.participantCount != null) && (
                    <p>
                      Participants:{" "}
                      {c.participantCount != null && `${c.participantCount}`}
                      {c.participantCount != null && c.participantNames && " - "}
                      {c.participantNames}
                    </p>
                  )}
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-muted">Original report</p>
                    <div className="grid grid-cols-2 gap-2">
                      {c.complaintPhotoUrls.length === 0 && (
                        <p className="text-xs text-muted">No photo</p>
                      )}
                      {c.complaintPhotoUrls.map((url) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={url}
                          src={url}
                          alt="Original report"
                          className="aspect-square w-full rounded-xl border border-border object-cover"
                        />
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-muted">Proof of cleanup</p>
                    {c.proofPhotoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={c.proofPhotoUrl}
                        alt="Proof of cleanup"
                        className="aspect-square w-full rounded-xl border border-border object-cover"
                      />
                    ) : (
                      <p className="text-xs text-muted">No photo</p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex gap-2.5">
                  <Button
                    type="button"
                    disabled={actingOn === c.cleanupId}
                    onClick={() => act(c.cleanupId, "verify")}
                    className="flex-1"
                  >
                    {actingOn === c.cleanupId ? <Spinner /> : <CheckIcon className="size-4" />}
                    Verify (+30)
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={actingOn === c.cleanupId}
                    onClick={() => act(c.cleanupId, "reject")}
                    className="flex-1"
                  >
                    Reject
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
