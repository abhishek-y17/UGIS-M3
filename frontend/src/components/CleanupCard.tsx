"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  acceptCleanupInvite,
  acceptCleanup,
  ApiError,
  applyForCleanup,
  decideCleanupParticipant,
  inviteCleanupParticipant,
  submitCleanupProof,
  type CleanupInfo,
  type CleanupParticipant,
  type ComplaintStatus,
} from "@/lib/api";
import { authHref } from "@/lib/authRedirect";
import { useAuth } from "@/lib/auth";
import { formatDateTime12 } from "@/lib/format";
import { BroomIcon, LockIcon } from "./icons";
import { PhotoPicker } from "./PhotoPicker";
import { Button, ButtonLink, Card, cx, FieldError, Label, Spinner, inputClass } from "./ui-styles";

/**
 * The cleanup section of a complaint's track page (roadmap Phase 5/7, v1).
 *
 * Accepting and submitting proof are authenticated (Phase 7) - "is this
 * visitor the owner" is read from the session, not a re-typed phone number.
 * Points never move here: accepting and submitting proof only change status,
 * exactly like the backend - the award happens later, when an admin
 * verifies, which this component can't do.
 */
export function CleanupCard({
  trackingId,
  complaintStatus,
  initial,
  initialJoinCleanup = false,
}: {
  trackingId: string;
  complaintStatus: ComplaintStatus;
  initial: CleanupInfo | undefined;
  initialJoinCleanup?: boolean;
}) {
  const [cleanup, setCleanup] = useState(initial);
  const [status, setStatus] = useState(complaintStatus);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialJoinCleanup) {
      cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [initialJoinCleanup]);

  return (
    <div ref={cardRef}>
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
            initialJoinCleanup={initialJoinCleanup}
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
    </div>
  );
}

function Resolved({ cleanup }: { cleanup: CleanupInfo }) {
  return (
    <div className="animate-fade">
      <p className="text-sm leading-relaxed">
        Cleaned by <span className="font-medium">{cleanup.ownerName}</span>
        {cleanup.verifiedAt && (
          <span className="text-muted"> - verified {formatDateTime12(cleanup.verifiedAt)}</span>
        )}
      </p>
      {cleanup.plannedAt && (
        <p className="mt-1 text-xs text-muted">Planned for {formatDateTime12(cleanup.plannedAt)}</p>
      )}
      {(cleanup.participantNames || cleanup.participantCount != null) && (
        <p className="mt-1.5 text-sm text-muted">
          {cleanup.participantCount != null &&
            `${cleanup.participantCount} participant${cleanup.participantCount === 1 ? "" : "s"}`}
          {cleanup.participantCount != null && cleanup.participantNames && ": "}
          {cleanup.participantNames}
        </p>
      )}
      <ParticipantList participants={cleanup.participants} />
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
        <span className="font-medium">{cleanup.ownerName}</span> submitted proof of cleanup -
        awaiting review.
      </p>
      {cleanup.plannedAt && (
        <p className="mt-1 text-xs text-muted">Planned for {formatDateTime12(cleanup.plannedAt)}</p>
      )}
      {cleanup.submittedAt && (
        <p className="mt-1 text-xs text-muted">Submitted {formatDateTime12(cleanup.submittedAt)}</p>
      )}
      {(cleanup.participantNames || cleanup.participantCount != null) && (
        <p className="mt-1.5 text-sm text-muted">
          {cleanup.participantCount != null &&
            `${cleanup.participantCount} participant${cleanup.participantCount === 1 ? "" : "s"}`}
          {cleanup.participantCount != null && cleanup.participantNames && ": "}
          {cleanup.participantNames}
        </p>
      )}
      <ParticipantList participants={cleanup.participants} />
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
  initialJoinCleanup,
  onSubmitted,
}: {
  trackingId: string;
  cleanup: CleanupInfo;
  initialJoinCleanup: boolean;
  onSubmitted: (next: CleanupInfo) => void;
}) {
  const { user, profile, loading: authLoading } = useAuth();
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
      {/* Full cleanup details - visible to anyone tracking this report, not
          just the owner, so others can see the work is planned and join. */}
      <p className="text-sm leading-relaxed">
        Locked by <span className="font-medium">{cleanup.ownerName}</span>
      </p>
      {cleanup.plannedAt && (
        <p className="mt-1 text-sm text-muted">
          Planned for <span className="font-medium text-foreground">{formatDateTime12(cleanup.plannedAt)}</span> -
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
      <ParticipantList participants={cleanup.participants} />

      {!authLoading && !user ? (
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-sm leading-relaxed text-muted">
            Log in to apply for this cleanup or accept an invite.
          </p>
          <ButtonLink
            href={authHref("/login", initialJoinCleanup ? `${nextUrl}?joinCleanup=1` : nextUrl)}
            variant="secondary"
            className="mt-3"
          >
            <LockIcon className="size-4" />
            Log in to join
          </ButtonLink>
        </div>
      ) : (
      <>
      <ParticipationActions
        trackingId={trackingId}
        cleanup={cleanup}
        onChange={onSubmitted}
        currentUserId={profile?.id ?? null}
        emphasizeApply={initialJoinCleanup}
      />
      {profile?.id === cleanup.ownerUserId && (
        <>
        <OwnerParticipantControls
          trackingId={trackingId}
          cleanup={cleanup}
          onChange={onSubmitted}
        />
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
            placeholder="Comma-separated - e.g. Alice, Bob, Priya"
            className={inputClass}
          />
        </div>
        <p className="text-xs text-muted">
          Add app users by username above so every approved participant receives cleanup points
          after admin verification. This text field is only for optional proof notes.
        </p>

        <FieldError>{error}</FieldError>

        <Button type="submit" disabled={uploading} className="w-full">
          {uploading ? (
            <>
              <Spinner />
              Submit proof
            </>
          ) : (
            "Submit proof"
          )}
        </Button>
        </form>
        </>
      )}
      </>
      )}
    </div>
  );
}

function ParticipantList({ participants }: { participants: CleanupParticipant[] }) {
  const approved = participants.filter((p) => p.status === "APPROVED");
  if (approved.length === 0) return null;
  return (
    <div className="mt-3 rounded-xl border border-border bg-surface-muted/45 p-3">
      <p className="text-xs font-medium text-muted">
        Approved participants ({approved.length})
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {approved.map((participant) => (
          <span
            key={participant.id}
            className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-xs ring-1 ring-inset ring-border"
          >
            <span>{participant.name}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function ParticipationActions({
  trackingId,
  cleanup,
  onChange,
  currentUserId,
  emphasizeApply,
}: {
  trackingId: string;
  cleanup: CleanupInfo;
  onChange: (next: CleanupInfo) => void;
  currentUserId: string | null;
  emphasizeApply: boolean;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useMemo(
    () => cleanup.participants.find((p) => p.userId === currentUserId) ?? null,
    [cleanup.participants, currentUserId],
  );

  async function run(action: "apply" | "accept") {
    setSubmitting(true);
    setError(null);
    try {
      const next =
        action === "apply"
          ? await applyForCleanup(trackingId)
          : await acceptCleanupInvite(trackingId);
      onChange(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update participation.");
    } finally {
      setSubmitting(false);
    }
  }

  if (current?.status === "APPROVED") {
    return <p className="mt-3 text-sm font-medium text-resolved">You are approved for this cleanup.</p>;
  }
  if (current?.status === "REQUESTED") {
    return <p className="mt-3 text-sm text-muted">Your request is waiting for owner approval.</p>;
  }
  if (current?.status === "INVITED") {
    return (
      <div className="mt-3">
        <Button type="button" size="sm" disabled={submitting} onClick={() => run("accept")}>
          {submitting ? <Spinner /> : "Accept invite"}
        </Button>
        <FieldError>{error}</FieldError>
      </div>
    );
  }
  if (!currentUserId) return null;
  if (cleanup.participants.some((p) => p.userId === currentUserId && p.status === "REJECTED")) {
    return <p className="mt-3 text-sm text-muted">Your participation request was not approved.</p>;
  }
  return (
    <div className="mt-3">
      <Button
        type="button"
        variant={emphasizeApply ? "primary" : "secondary"}
        size="sm"
        disabled={submitting}
        onClick={() => run("apply")}
      >
        {submitting ? <Spinner /> : "Apply to join"}
      </Button>
      <FieldError>{error}</FieldError>
    </div>
  );
}

function OwnerParticipantControls({
  trackingId,
  cleanup,
  onChange,
}: {
  trackingId: string;
  cleanup: CleanupInfo;
  onChange: (next: CleanupInfo) => void;
}) {
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shareLink =
    typeof window === "undefined"
      ? ""
      : `${window.location.origin}/track/${encodeURIComponent(trackingId)}?joinCleanup=1`;
  const pending = cleanup.participants.filter((p) => p.status === "REQUESTED");

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy("invite");
    setError(null);
    try {
      const next = await inviteCleanupParticipant(trackingId, username);
      setUsername("");
      onChange(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not invite that username.");
    } finally {
      setBusy(null);
    }
  }

  async function decide(participantId: string, decision: "approve" | "reject") {
    setBusy(participantId + decision);
    setError(null);
    try {
      onChange(await decideCleanupParticipant(trackingId, participantId, decision));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update this request.");
    } finally {
      setBusy(null);
    }
  }

  async function copyLink() {
    if (!shareLink) return;
    await navigator.clipboard?.writeText(shareLink);
  }

  return (
    <div className="mt-4 space-y-3 rounded-xl border border-border bg-surface-muted/45 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Manage participants</p>
        <Button type="button" variant="secondary" size="sm" onClick={copyLink}>
          Copy apply link
        </Button>
      </div>
      <form onSubmit={invite} className="flex gap-2">
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="@username"
          className={inputClass}
        />
        <Button type="submit" size="sm" disabled={busy === "invite" || !username.trim()}>
          {busy === "invite" ? <Spinner /> : "Invite"}
        </Button>
      </form>
      {pending.length > 0 && (
        <div className="space-y-2">
          {pending.map((participant) => (
            <div key={participant.id} className="flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0 truncate">
                {participant.name}
              </span>
              <span className="flex shrink-0 gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  disabled={busy === participant.id + "approve"}
                  onClick={() => decide(participant.id, "approve")}
                >
                  Approve
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy === participant.id + "reject"}
                  onClick={() => decide(participant.id, "reject")}
                >
                  Reject
                </Button>
              </span>
            </div>
          ))}
        </div>
      )}
      <FieldError>{error}</FieldError>
    </div>
  );
}

/**
 * Half-hour slots across daylight hours, labelled on a 12-hour clock. Values
 * stay 24-hour "HH:MM" so they combine cleanly with the date input.
 */
const CLEANUP_TIME_OPTIONS: { value: string; label: string }[] = (() => {
  const options: { value: string; label: string }[] = [];
  for (let hour = 6; hour <= 20; hour += 1) {
    for (const minute of [0, 30]) {
      const value = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
      const period = hour < 12 ? "AM" : "PM";
      const hour12 = hour % 12 === 0 ? 12 : hour % 12;
      options.push({
        value,
        label: `${hour12}:${String(minute).padStart(2, "0")} ${period}`,
      });
    }
  }
  return options;
})();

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
  const [plannedDate, setPlannedDate] = useState("");
  const [plannedTime, setPlannedTime] = useState("09:00");
  const [error, setError] = useState<string | null>(null);

  // Local calendar date, "YYYY-MM-DD" — the earliest a cleanup can be planned.
  const todayStr = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!plannedDate) {
      setError("Pick a date for the cleanup.");
      return;
    }
    // The inputs carry no timezone — treated as the reporter's local time
    // (Bangalore), same as every other time this app collects from a form.
    const planned = new Date(`${plannedDate}T${plannedTime}`);
    if (Number.isNaN(planned.getTime())) {
      setError("Pick a valid date and time.");
      return;
    }
    if (planned.getTime() < Date.now()) {
      setError("Pick a date and time in the future.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const next = await acceptCleanup(trackingId, {
        plannedAt: planned.toISOString(),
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
          <ButtonLink href={authHref("/login", nextUrl)} variant="secondary">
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
        <Label htmlFor="accept-date" hint="required">
          Planned cleaning time
        </Label>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            id="accept-date"
            type="date"
            required
            min={todayStr}
            value={plannedDate}
            onChange={(e) => setPlannedDate(e.target.value)}
            disabled={submitting}
            className={cx(inputClass, "sm:flex-1")}
          />
          <select
            id="accept-time"
            aria-label="Planned cleaning time"
            value={plannedTime}
            onChange={(e) => setPlannedTime(e.target.value)}
            disabled={submitting}
            className={cx(inputClass, "sm:flex-1")}
          >
            {CLEANUP_TIME_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <p className="mt-1.5 text-xs text-muted">
          Shown to other citizens tracking this report, so they know when you plan to clean it up
          and can join.
        </p>
      </div>

      <FieldError>{error}</FieldError>

      <div className="flex gap-2.5">
        <Button
          type="submit"
          disabled={submitting || !plannedDate}
          className="flex-1"
        >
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
