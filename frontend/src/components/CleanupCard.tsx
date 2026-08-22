"use client";

import { useState } from "react";

import {
  acceptCleanup,
  ApiError,
  submitCleanupProof,
  type CleanupInfo,
  type ComplaintStatus,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { BroomIcon, LockIcon } from "./icons";
import { PhotoPicker } from "./PhotoPicker";
import { Button, ButtonLink, Card, FieldError, Label, Spinner, inputClass } from "./ui";

/**
 * The cleanup section of a complaint's track page (roadmap Phase 5/7, v1).
 *
 * Accepting and submitting proof are authenticated (Phase 7) — "is this
 * visitor the owner" is read from the session, not a re-typed phone number.
 * Points never move here: accepting and submitting proof only change status,
 * exactly like the backend — the award happens later, when an admin
 * verifies, which this component can't do.
 */
export function CleanupCard({
  trackingId,
  complaintStatus,
  initial,
}: {
  trackingId: string;
  complaintStatus: ComplaintStatus;
  initial: CleanupInfo | undefined;
}) {
  const [cleanup, setCleanup] = useState(initial);
  const [status, setStatus] = useState(complaintStatus);

  return (
    <Card className="p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-medium text-muted">
        <BroomIcon className="size-4" />
        Cleanup
      </h2>

      {status === "RESOLVED" && cleanup?.status === "VERIFIED" && (
        <Resolved cleanup={cleanup} />
      )}

      {status === "IN_PROGRESS" && cleanup?.status === "PROOF_SUBMITTED" && (
        <ProofSubmitted cleanup={cleanup} />
      )}

      {status === "IN_PROGRESS" && cleanup?.status === "ACCEPTED" && (
        <Locked
          trackingId={trackingId}
          cleanup={cleanup}
          onSubmitted={(next) => setCleanup(next)}
        />
      )}

      {status === "REPORTED" && (
        <Open
          trackingId={trackingId}
          previousAttemptRejected={cleanup?.status === "REJECTED"}
          onAccepted={(next) => {
            setCleanup(next);
            setStatus("IN_PROGRESS");
          }}
        />
      )}
    </Card>
  );
}

function Resolved({ cleanup }: { cleanup: CleanupInfo }) {
  return (
    <div className="animate-fade">
      <p className="text-sm leading-relaxed">
        Cleaned by <span className="font-medium">{cleanup.ownerName}</span>
        {cleanup.verifiedAt && (
          <span className="text-muted"> · verified {formatDateTime(cleanup.verifiedAt)}</span>
        )}
      </p>
      {cleanup.plannedAt && (
        <p className="mt-1 text-xs text-muted">Planned for {formatDateTime(cleanup.plannedAt)}</p>
      )}
      {(cleanup.participantNames || cleanup.participantCount != null) && (
        <p className="mt-1.5 text-sm text-muted">
          {cleanup.participantCount != null &&
            `${cleanup.participantCount} participant${cleanup.participantCount === 1 ? "" : "s"}`}
          {cleanup.participantCount != null && cleanup.participantNames && ": "}
          {cleanup.participantNames}
        </p>
      )}
      {cleanup.proofPhotoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cleanup.proofPhotoUrl}
          alt="Proof the issue was cleaned"
          className="mt-3 w-full rounded-2xl border border-border bg-surface-muted object-cover"
        />
      )}
    </div>
  );
}

function ProofSubmitted({ cleanup }: { cleanup: CleanupInfo }) {
  return (
    <div className="animate-fade">
      <p className="text-sm leading-relaxed">
        <span className="font-medium">{cleanup.ownerName}</span> submitted proof of cleanup —
        awaiting review.
      </p>
      {cleanup.plannedAt && (
        <p className="mt-1 text-xs text-muted">Planned for {formatDateTime(cleanup.plannedAt)}</p>
      )}
      {cleanup.submittedAt && (
        <p className="mt-1 text-xs text-muted">Submitted {formatDateTime(cleanup.submittedAt)}</p>
      )}
      {(cleanup.participantNames || cleanup.participantCount != null) && (
        <p className="mt-1.5 text-sm text-muted">
          {cleanup.participantCount != null &&
            `${cleanup.participantCount} participant${cleanup.participantCount === 1 ? "" : "s"}`}
          {cleanup.participantCount != null && cleanup.participantNames && ": "}
          {cleanup.participantNames}
        </p>
      )}
      {cleanup.proofPhotoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cleanup.proofPhotoUrl}
          alt="Proof the issue was cleaned"
          className="mt-3 w-full rounded-2xl border border-border bg-surface-muted object-cover"
        />
      )}
    </div>
  );
}

function Locked({
  trackingId,
  cleanup,
  onSubmitted,
}: {
  trackingId: string;
  cleanup: CleanupInfo;
  onSubmitted: (next: CleanupInfo) => void;
}) {
  const { user, loading: authLoading } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [participantNames, setParticipantNames] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("A proof photo is required.");
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const next = await submitCleanupProof(trackingId, {
        file,
        participantNames: participantNames.trim() || undefined,
      });
      onSubmitted(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit proof. Try again.");
    } finally {
      setUploading(false);
    }
  }

  const nextUrl = `/track/${encodeURIComponent(trackingId)}`;

  return (
    <div className="animate-fade">
      {/* Full cleanup details — visible to anyone tracking this report, not
          just the owner, so others can see the work is planned and join. */}
      <p className="text-sm leading-relaxed">
        Locked by <span className="font-medium">{cleanup.ownerName}</span>
      </p>
      {cleanup.plannedAt && (
        <p className="mt-1 text-sm text-muted">
          Planned for <span className="font-medium text-foreground">{formatDateTime(cleanup.plannedAt)}</span> —
          join in if you can make it.
        </p>
      )}
      {(cleanup.participantNames || cleanup.participantCount != null) && (
        <p className="mt-1.5 text-sm text-muted">
          {cleanup.participantCount != null &&
            `${cleanup.participantCount} participant${cleanup.participantCount === 1 ? "" : "s"}`}
          {cleanup.participantCount != null && cleanup.participantNames && ": "}
          {cleanup.participantNames}
        </p>
      )}

      {!authLoading && !user ? (
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-sm leading-relaxed text-muted">
            Log in as {cleanup.ownerName} to upload proof of cleanup.
          </p>
          <ButtonLink
            href={`/login?next=${encodeURIComponent(nextUrl)}`}
            variant="secondary"
            className="mt-3"
          >
            <LockIcon className="size-4" />
            Log in
          </ButtonLink>
        </div>
      ) : (
      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 border-t border-border pt-4">
        <p className="text-sm font-medium">Upload proof of cleanup</p>

        <PhotoPicker onChange={setFile} disabled={uploading} />

        <div>
          <Label htmlFor="cleanup-names" hint="optional">
            Participant names
          </Label>
          <input
            id="cleanup-names"
            type="text"
            value={participantNames}
            onChange={(e) => setParticipantNames(e.target.value)}
            disabled={uploading}
            placeholder="Comma-separated — e.g. Alice, Bob, Priya"
            className={inputClass}
          />
        </div>
        <p className="text-xs text-muted">
          The participant count shown afterward is however many names you enter here — there is no
          separate count to fill in. Names are recorded for display only; points go to the verified
          account that locked this cleanup.
        </p>

        <FieldError>{error}</FieldError>

        <Button type="submit" disabled={uploading} className="w-full">
          {uploading ? <Spinner /> : "Submit proof"}
        </Button>
      </form>
      )}
    </div>
  );
}

function Open({
  trackingId,
  previousAttemptRejected,
  onAccepted,
}: {
  trackingId: string;
  previousAttemptRejected: boolean;
  onAccepted: (next: CleanupInfo) => void;
}) {
  const { user, loading: authLoading } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [plannedAt, setPlannedAt] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      // <input type="datetime-local"> has no timezone of its own — treated as
      // the reporter's local time (Bangalore), same as every other time this
      // app collects from a form.
      const next = await acceptCleanup(trackingId, {
        plannedAt: plannedAt ? new Date(plannedAt).toISOString() : undefined,
      });
      onAccepted(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not lock this cleanup. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const nextUrl = `/track/${encodeURIComponent(trackingId)}`;

  if (!expanded) {
    return (
      <div className="animate-fade">
        {previousAttemptRejected && (
          <p className="mb-3 text-sm text-muted">
            A previous cleanup attempt on this report wasn&rsquo;t verified.
          </p>
        )}
        <p className="mb-3 text-sm leading-relaxed text-muted">
          Nobody has taken this on yet. Cleaning it up earns points once an admin verifies your
          proof.
        </p>
        {!authLoading && !user ? (
          <ButtonLink href={`/login?next=${encodeURIComponent(nextUrl)}`} variant="secondary">
            <LockIcon className="size-4" />
            Log in to accept
          </ButtonLink>
        ) : (
          <Button type="button" variant="secondary" onClick={() => setExpanded(true)}>
            Accept cleanup
          </Button>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="animate-fade space-y-3.5">
      <div>
        <Label htmlFor="accept-date" hint="optional">
          Planned cleaning time
        </Label>
        <input
          id="accept-date"
          type="datetime-local"
          value={plannedAt}
          onChange={(e) => setPlannedAt(e.target.value)}
          disabled={submitting}
          className={inputClass}
        />
        <p className="mt-1.5 text-xs text-muted">
          Shown to other citizens tracking this report, so they know when you plan to clean it up
          and can join.
        </p>
      </div>

      <FieldError>{error}</FieldError>

      <div className="flex gap-2.5">
        <Button type="submit" disabled={submitting} className="flex-1">
          {submitting ? <Spinner /> : "Lock this cleanup"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={submitting}
          onClick={() => setExpanded(false)}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
