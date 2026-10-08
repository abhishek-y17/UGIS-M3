"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  ApiError,
  classifyPhoto,
  createComplaint,
  type IssueType,
} from "@/lib/api";
import { authHref } from "@/lib/authRedirect";
import { useAuth } from "@/lib/auth";
import { ISSUE_LABELS } from "@/lib/format";
import { peekPlace } from "@/lib/geo";
import { revalidateReports } from "@/lib/revalidate";
import {
  clearReportDraft,
  loadReportDraft,
  REPORT_DRAFT_NEXT,
  saveReportDraft,
  type ReportDraft,
} from "@/lib/reportDraft";
import { AlertIcon, CheckIcon } from "./icons";
import { LocationPicker, type Coords } from "./LocationPicker";
import { PhotoPicker } from "./PhotoPicker";
import {
  Button,
  cx,
  FieldError,
  inputClass,
  Label,
  Spinner,
} from "./ui-styles";

const ISSUE_ORDER: IssueType[] = [
  "POTHOLE",
  "GARBAGE",
  "SEWAGE",
  "DRAINAGE",
  "FOOTPATH",
  "OTHER",
];

const MIN_DESCRIPTION = 10;
const MAX_DESCRIPTION = 2000;

type Submitting =
  | { phase: "idle" }
  | { phase: "creating" };

export function ReportForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const resumeDraft = searchParams.get("resumeDraft") === "1";

  const [issueType, setIssueType] = useState<IssueType | null>(null);
  const [description, setDescription] = useState("");
  const [addressText, setAddressText] = useState("");
  const [coords, setCoords] = useState<Coords | null>(null);
  const [locationPickerKey, setLocationPickerKey] = useState(0);
  const [photo, setPhoto] = useState<File | null>(null);
  const [aiStatus, setAiStatus] = useState<"idle" | "analyzing" | "done" | "error">("idle");
  const [aiMsg, setAiMsg] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState<Submitting>({ phase: "idle" });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const resumeAttemptedRef = useRef(false);

  const busy = submitting.phase !== "idle";

  function currentDraft() {
    return {
      issueType,
      description,
      addressText,
      coords,
      photo,
    };
  }

  function applyDraft(draft: ReportDraft) {
    setIssueType(draft.issueType);
    setDescription(draft.description);
    setAddressText(draft.addressText);
    setCoords(draft.coords);
    setLocationPickerKey((key) => key + 1);
    setPhoto(draft.photo);
  }

  function validate(
    draft: Pick<ReportDraft, "description" | "coords" | "photo"> & {
      issueType: IssueType | null;
    },
  ) {
    const errors: Record<string, string> = {};
    if (!draft.issueType) {
      errors.issueType = "Select the kind of issue you're reporting.";
    }
    if (!draft.photo) {
      errors.photo = "A photo is required to report an issue.";
    }
    const trimmed = draft.description.trim();
    if (trimmed.length < MIN_DESCRIPTION) {
      errors.description = `Please add at least ${MIN_DESCRIPTION} characters so the issue is clear.`;
    } else if (trimmed.length > MAX_DESCRIPTION) {
      errors.description = `That's longer than ${MAX_DESCRIPTION} characters.`;
    }
    if (!draft.coords) {
      errors.location = "We need your location to place this report on the map.";
    }
    return errors;
  }

  const submitDraft = useCallback(
    async (draft: Omit<ReportDraft, "savedAt">) => {
      if (!draft.coords || !draft.photo) return;

      try {
        setSubmitting({ phase: "creating" });
        const geocoded = peekPlace(draft.coords.latitude, draft.coords.longitude);
        // Report and photo are created in one request — a report without an
        // image is rejected by the backend (and the database), so there is no
        // half-submitted state to recover from.
        const created = await createComplaint(
          {
            description: draft.description.trim(),
            issueType: draft.issueType,
            latitude: draft.coords.latitude,
            longitude: draft.coords.longitude,
            addressText: draft.addressText.trim() || undefined,
            geocodedAddress: geocoded?.label || undefined,
          },
          draft.photo,
        );

        await clearReportDraft();
        // Drop the cached report reads before navigating, so the map, the home
        // page counters and the recent list all show this report the moment
        // the citizen goes looking for it. Never fatal: the report is already
        // filed, and a failure here only means the counters lag a minute.
        await revalidateReports().catch(() => {});
        router.push(`/report/submitted/${created.trackingId}`);
      } catch (err) {
        setSubmitting({ phase: "idle" });
        if (err instanceof ApiError) {
          setFieldErrors(err.fieldErrors);
          setFormError(err.message);
        } else {
          setFormError("Something went wrong. Please try again.");
        }
        errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    },
    [router],
  );

  useEffect(() => {
    if (!resumeDraft || authLoading || resumeAttemptedRef.current) return;
    resumeAttemptedRef.current = true;

    loadReportDraft().then((draft) => {
      if (!draft) return;
      applyDraft(draft);
      if (user) {
        setFormError("Submitting your saved report...");
        void submitDraft(draft);
      }
    });
  }, [authLoading, resumeDraft, submitDraft, user]);

  async function handleAiFill() {
    if (!photo) return;

    setAiMsg(null);
    setAiStatus("analyzing");

    try {
      const result = await classifyPhoto(photo);
      setIssueType(result.issueType);
      setDescription(result.description);
      setAiStatus("done");
    } catch {
      setAiStatus("error");
      setAiMsg("Couldn't analyze the photo - please fill it in manually.");
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;

    setFormError(null);
    const current = currentDraft();
    const errors = validate(current);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (!current.coords || !current.issueType) return;
    const draft = { ...current, coords: current.coords, issueType: current.issueType };

    if (authLoading) {
      setFormError("Checking your session. Try again in a moment.");
      return;
    }

    if (!user) {
      await saveReportDraft(draft);
      router.push(authHref("/login", REPORT_DRAFT_NEXT));
      return;
    }

    await submitDraft(draft);
  }

  const remaining = MAX_DESCRIPTION - description.length;

  return (
    <form onSubmit={handleSubmit} noValidate className="stagger space-y-7">
      <div ref={errorRef}>
        {formError && (
          <div
            role="alert"
            className="animate-pop flex items-start gap-3 rounded-xl border border-primary/30 bg-primary-soft p-3.5"
          >
            <span className="mt-0.5 shrink-0 text-primary">
              <AlertIcon className="size-5" />
            </span>
            <p className="text-sm">{formError}</p>
          </div>
        )}
      </div>

      <fieldset disabled={busy} className="space-y-2">
        <legend className="mb-2.5 text-sm font-medium">
          What kind of issue is it?
        </legend>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {ISSUE_ORDER.map((type) => {
            const selected = issueType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => setIssueType(type)}
                aria-pressed={selected}
                className={cx(
                  "flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 px-3 py-3",
                  "text-sm font-medium transition-all duration-200 active:scale-[0.97]",
                  selected
                    ? "border-primary bg-primary text-primary-contrast shadow-sm"
                    : "border-border bg-surface hover:border-primary/40 hover:bg-surface-muted",
                )}
              >
                {selected && <CheckIcon className="size-4 shrink-0" />}
                {ISSUE_LABELS[type]}
              </button>
            );
          })}
        </div>
        <FieldError>{fieldErrors.issueType}</FieldError>
      </fieldset>

      <div>
        <span className="mb-1.5 block text-sm font-medium">
          Photo <span className="text-muted">required</span>
        </span>
        <div className="[&_.mt-2.text-center]:hidden">
          <PhotoPicker onChange={setPhoto} disabled={busy} />
        </div>
        <FieldError>{fieldErrors.photo}</FieldError>
        <div className="mt-4">
          <Button
            type="button"
            onClick={handleAiFill}
            disabled={busy || !photo || aiStatus === "analyzing"}
            size="lg"
            className={cx(
              "w-full sm:w-auto",
              photo &&
                "bg-gradient-to-r from-primary to-secondary text-white shadow-[var(--shadow-lift)] hover:brightness-105",
            )}
          >
            {aiStatus === "analyzing" ? (
              <>
                <Spinner />
                Reading the photo&hellip;
              </>
            ) : aiStatus === "done" ? (
              <>
                <CheckIcon className="size-5" />
                Filled
              </>
            ) : (
              <>
                <SparkleIcon className="size-5" />
                Fill with AI
              </>
            )}
          </Button>

          <div className="mt-2 min-h-[1.125rem] text-xs leading-tight">
            {!photo ? (
              <p className="text-muted">Add a photo first</p>
            ) : aiStatus === "done" ? (
              <p className="font-medium text-secondary">
                Fields filled from your photo &mdash; edit anything below.
              </p>
            ) : aiStatus === "error" && aiMsg ? (
              <p className="text-primary">{aiMsg}</p>
            ) : null}
          </div>

          <p className="mt-1 text-xs text-muted">AI-assisted classification</p>
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-medium">Location</span>
        <LocationPicker
          key={locationPickerKey}
          value={coords}
          onChange={setCoords}
        />
        <FieldError>{fieldErrors.location}</FieldError>
      </div>

      <div>
        <Label htmlFor="description" hint="required">
          Describe the issue
        </Label>
        <textarea
          id="description"
          rows={4}
          value={description}
          disabled={busy}
          maxLength={MAX_DESCRIPTION}
          aria-invalid={Boolean(fieldErrors.description)}
          aria-describedby="description-count"
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Deep pothole in the left lane, roughly a foot across. Two-wheelers are swerving into traffic to avoid it."
          className={cx(inputClass, "resize-y")}
        />
        <div className="mt-1.5 flex items-baseline justify-between gap-3">
          <FieldError>{fieldErrors.description}</FieldError>
          <span
            id="description-count"
            className={cx(
              "ml-auto shrink-0 text-xs tabular-nums",
              remaining < 100 ? "text-primary" : "text-muted",
            )}
          >
            {description.length}/{MAX_DESCRIPTION}
          </span>
        </div>
      </div>

      <div>
        <Label htmlFor="addressText" hint="optional">
          Nearest landmark
        </Label>
        <input
          id="addressText"
          type="text"
          value={addressText}
          disabled={busy}
          maxLength={500}
          onChange={(e) => setAddressText(e.target.value)}
          placeholder="e.g. opposite Trinity Metro station"
          className={inputClass}
        />
      </div>

      <div className="border-t border-border pt-5">
        <Button
          type="submit"
          size="md"
          disabled={busy || !photo || !coords}
          className="w-full"
        >
          {busy && <Spinner />}
          {submitting.phase === "creating"
            ? "Submitting..."
            : user
              ? "Submit report"
              : "Continue to submit"}
        </Button>
      </div>
    </form>
  );
}

function SparkleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M12 2.5l1.9 5.1a3 3 0 0 0 1.8 1.8L20.5 11l-4.8 1.8a3 3 0 0 0-1.8 1.8L12 19.5l-1.9-4.9a3 3 0 0 0-1.8-1.8L3.5 11l4.8-1.6a3 3 0 0 0 1.8-1.8L12 2.5z" />
      <path
        d="M18.5 14.5l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7.7-1.9z"
        opacity="0.65"
      />
    </svg>
  );
}
