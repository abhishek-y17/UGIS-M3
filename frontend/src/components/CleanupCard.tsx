"use client";

import { useState } from "react";

import {
  acceptCleanup,
  ApiError,
  submitCleanupProof,
  type CleanupInfo,
  type ComplaintStatus,
} from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { BroomIcon } from "./icons";
import { PhotoPicker } from "./PhotoPicker";
import { Button, Card, FieldError, Label, Spinner, inputClass } from "./ui";

/**
 * The cleanup section of a complaint's track page (roadmap Phase 5, v1).
 *
 * There is no login, so "is this visitor the owner" can't be read from a
 * session — every state below either shows read-only information to anyone,
 * or asks for a phone number to re-identify the caller, the same bar the rest
 * of this app uses for "an account". Points never move here: accepting and
 * submitting proof only change status, exactly like the backend — the award
 * happens later, when an admin verifies, which this component can't do.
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
      {cleanup.submittedAt && (
        <p className="mt-1 text-xs text-muted">Submitted {formatDateTime(cleanup.submittedAt)}</p>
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
  const [uploading, setUploading] = useState(false);
  const [phone, setPhone] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [participantNames, setParticipantNames] = useState("");
  const [participantCount, setParticipantCount] = useState("");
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
        phone,
        file,
        participantNames: participantNames.trim() || undefined,
        participantCount: participantCount ? Number(participantCount) : undefined,
      });
      onSubmitted(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit proof. Try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="animate-fade">
      <p className="text-sm leading-relaxed">
        Locked by <span className="font-medium">{cleanup.ownerName}</span>
      </p>
      {cleanup.plannedDate && (
        <p className="mt-1 text-sm text-muted">Planned for {formatDate(cleanup.plannedDate)}</p>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 border-t border-border pt-4">
        <p className="text-sm font-medium">Are you {cleanup.ownerName}? Upload proof</p>

        <PhotoPicker onChange={setFile} disabled={uploading} />

        <div>
          <Label htmlFor="cleanup-phone">Your phone number</Label>
          <input
            id="cleanup-phone"
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            disabled={uploading}
            placeholder="The number you locked this with"
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="cleanup-participants" hint="optional">
              Participants
            </Label>
            <input
              id="cleanup-participants"
              type="number"
              min={0}
              value={participantCount}
              onChange={(e) => setParticipantCount(e.target.value)}
              disabled={uploading}
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="cleanup-names" hint="optional">
              Names
            </Label>
            <input
              id="cleanup-names"
              type="text"
              value={participantNames}
              onChange={(e) => setParticipantNames(e.target.value)}
              disabled={uploading}
              placeholder="Comma-separated"
              className={inputClass}
            />
          </div>
        </div>
        <p className="text-xs text-muted">
          Names and count are recorded for display only — points go to the verified account that
          locked this cleanup.
        </p>

        <FieldError>{error}</FieldError>

        <Button type="submit" disabled={uploading} className="w-full">
          {uploading ? <Spinner /> : "Submit proof"}
        </Button>
      </form>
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
  const [expanded, setExpanded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [plannedDate, setPlannedDate] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const next = await acceptCleanup(trackingId, {
        name,
        phone,
        plannedDate: plannedDate || undefined,
      });
      onAccepted(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not lock this cleanup. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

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
        <Button type="button" variant="secondary" onClick={() => setExpanded(true)}>
          Accept cleanup
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="animate-fade space-y-3.5">
      <div>
        <Label htmlFor="accept-name">Your name</Label>
        <input
          id="accept-name"
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={submitting}
          className={inputClass}
        />
      </div>
      <div>
        <Label htmlFor="accept-phone" hint="identifies your account for points">
          Phone number
        </Label>
        <input
          id="accept-phone"
          type="tel"
          required
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          disabled={submitting}
          className={inputClass}
        />
      </div>
      <div>
        <Label htmlFor="accept-date" hint="optional">
          Planned date
        </Label>
        <input
          id="accept-date"
          type="date"
          value={plannedDate}
          onChange={(e) => setPlannedDate(e.target.value)}
          disabled={submitting}
          className={inputClass}
        />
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
