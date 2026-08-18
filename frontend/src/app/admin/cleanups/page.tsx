"use client";

import { useState } from "react";

import {
  fetchPendingCleanups,
  rejectCleanup,
  verifyCleanup,
  type AdminCleanupSummary,
} from "@/lib/admin";
import { ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { Button, Card, EmptyState, Label, Spinner, inputClass } from "@/components/ui";
import { CheckIcon, InboxIcon } from "@/components/icons";

/**
 * Manual verification queue (roadmap Phase 5). Not linked from the site nav
 * on purpose — the `X-Admin-Key` header this sends is a shared secret, not a
 * login, so there is nothing here worth advertising to a citizen browsing the
 * app. See docs/PROCESS.md for why v1 has no real admin auth.
 */
export default function AdminCleanupsPage() {
  const [key, setKey] = useState("");
  const [items, setItems] = useState<AdminCleanupSummary[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actingOn, setActingOn] = useState<string | null>(null);

  async function load(activeKey: string) {
    setLoading(true);
    setError(null);
    try {
      const page = await fetchPendingCleanups(activeKey);
      setItems(page.items);
    } catch (err) {
      setItems(null);
      setError(
        err instanceof ApiError && err.status === 403
          ? "That key was rejected. Check app.admin.key on the backend."
          : "Could not load the queue.",
      );
    } finally {
      setLoading(false);
    }
  }

  function handleKeySubmit(e: React.FormEvent) {
    e.preventDefault();
    load(key);
  }

  async function act(cleanupId: string, action: "verify" | "reject") {
    setActingOn(cleanupId);
    try {
      const fn = action === "verify" ? verifyCleanup : rejectCleanup;
      await fn(key, cleanupId);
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
        No image classifier exists yet (Phase 3) — every proof here is checked by a human against
        the original report before points are awarded.
      </p>

      <form onSubmit={handleKeySubmit} className="mt-6 flex items-end gap-2.5">
        <div className="flex-1">
          <Label htmlFor="admin-key">Admin key</Label>
          <input
            id="admin-key"
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            className={inputClass}
            autoComplete="off"
          />
        </div>
        <Button type="submit" disabled={loading || !key}>
          {loading ? <Spinner /> : "Load queue"}
        </Button>
      </form>

      {error && (
        <p role="alert" className="mt-4 text-sm text-primary">
          {error}
        </p>
      )}

      {items && items.length === 0 && (
        <div className="mt-8">
          <EmptyState
            icon={<InboxIcon className="size-6" />}
            title="Nothing pending"
            description="No cleanups are waiting for review right now."
          />
        </div>
      )}

      {items && items.length > 0 && (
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
                    Owner: <span className="text-foreground">{c.ownerName}</span> ({c.ownerPhone})
                  </p>
                  {c.plannedDate && <p>Planned for {formatDate(c.plannedDate)}</p>}
                  {(c.participantNames || c.participantCount != null) && (
                    <p>
                      Participants:{" "}
                      {c.participantCount != null && `${c.participantCount}`}
                      {c.participantCount != null && c.participantNames && " — "}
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
