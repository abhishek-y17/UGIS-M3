"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  ApiError,
  classifyPhoto,
  createComplaint,
  isReportableIssue,
  REPORTABLE_ISSUES,
  type Classification,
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
import { DetectionPanel, type PhotoCheck } from "./DetectionPanel";
import { AlertIcon, ArrowRightIcon, CheckIcon } from "./icons";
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

const MIN_DESCRIPTION = 10;
const MAX_DESCRIPTION = 2000;
/**
 * Covers a cold start of the photo-check service plus the model locating the
 * issue (usually under 10 s, but 30-60 s on a slow connection); past this,
 * offer a retry.
 */
const CHECK_TIMEOUT_MS = 90_000;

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
  /** Object URL of `photo`, for drawing the detection boxes over it. */
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const photoUrlRef = useRef<string | null>(null);
  const [photoPickerKey, setPhotoPickerKey] = useState(0);
  const [check, setCheck] = useState<PhotoCheck>("idle");
  /** The last check's full result (label, boxes, reason) for the detection panel. */
  const [checkResult, setCheckResult] = useState<Classification | null>(null);
  /** Bumped per check; a response for a replaced photo is dropped. */
  const checkTokenRef = useRef(0);
  /** The last description we filled in, so we never overwrite the citizen's own text. */
  const autoDescriptionRef = useRef("");

  const [submitting, setSubmitting] = useState<Submitting>({ phase: "idle" });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const resumeAttemptedRef = useRef(false);

  const busy = submitting.phase !== "idle";
  const canPickIssue = check === "accepted" || check === "error";
  const photoCleared = check === "accepted" || (check === "error" && Boolean(issueType));

  // Release the photo's object URL when the form goes away.
  useEffect(
    () => () => {
      if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
      photoUrlRef.current = null;
    },
    [],
  );

  /** Swaps the photo and its object URL together, releasing the old URL. */
  function replacePhoto(file: File | null) {
    if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    const url = file ? URL.createObjectURL(file) : null;
    photoUrlRef.current = url;
    setPhotoUrl(url);
    setPhoto(file);
  }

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
    // A saved draft already passed the photo check before it was stored.
    const reportable = isReportableIssue(draft.issueType);
    setIssueType(reportable ? draft.issueType : null);
    setCheck(reportable ? "accepted" : "idle");
    setDescription(draft.description);
    setAddressText(draft.addressText);
    setCoords(draft.coords);
    setLocationPickerKey((key) => key + 1);
    setCheckResult(null);
    replacePhoto(draft.photo);
  }

  function validate(
    draft: Pick<ReportDraft, "description" | "coords" | "photo"> & {
      issueType: IssueType | null;
    },
  ) {
    const errors: Record<string, string> = {};
    if (!draft.photo) {
      errors.photo = "A photo is required to report an issue.";
    } else if (check === "rejected") {
      errors.photo = "This photo doesn't show a pothole, garbage or sewage issue.";
    } else if (check === "checking") {
      errors.photo = "Still checking your photo.";
    } else if (check === "idle") {
      errors.photo = "Tap Fill with AI so we can check your photo.";
    }
    if (!draft.issueType || !isReportableIssue(draft.issueType)) {
      errors.issueType = "Select the kind of issue you're reporting.";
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

  function fillDescription(text: string) {
    setDescription((current) => {
      if (current.trim() && current !== autoDescriptionRef.current) return current;
      autoDescriptionRef.current = text;
      return text;
    });
  }

  async function checkPhoto(file: File) {
    const token = ++checkTokenRef.current;
    setCheck("checking");
    setCheckResult(null);
    setIssueType(null);
    setFieldErrors((errors) => {
      const next = { ...errors };
      delete next.photo;
      delete next.issueType;
      return next;
    });

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
    try {
      const result = await classifyPhoto(file, controller.signal);
      if (checkTokenRef.current !== token) return;
      setCheckResult(result);
      if (result.status === "accepted") {
        setIssueType(result.issueType);
        if (result.description) fillDescription(result.description);
      }
      setCheck(result.status);
    } catch {
      if (checkTokenRef.current === token) setCheck("error");
    } finally {
      window.clearTimeout(timeout);
    }
  }

  function handlePhotoChange(file: File | null) {
    replacePhoto(file);
    // A new photo needs its own check; drop any result for the old one.
    checkTokenRef.current++;
    setCheck("idle");
    setCheckResult(null);
    setIssueType(null);
  }

  function retryCheck() {
    if (photo) void checkPhoto(photo);
  }

  function choosePhotoAgain() {
    // Remounting the picker clears its preview and inputs.
    setPhotoPickerKey((key) => key + 1);
    handlePhotoChange(null);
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

  const panelProps = {
    photoUrl,
    check,
    result: checkResult,
    onRetry: retryCheck,
    onChooseAgain: choosePhotoAgain,
  };

  return (
    <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-10 xl:gap-12">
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

        <div>
          <span className="mb-1.5 block text-sm font-medium">
            Photo <span className="text-muted">required</span>
          </span>
          <div className="[&_.mt-2.text-center]:hidden">
            <PhotoPicker
              key={photoPickerKey}
              onChange={handlePhotoChange}
              disabled={busy}
            />
          </div>
          <FieldError>{fieldErrors.photo}</FieldError>
          <FillWithAiButton
            check={check}
            hasPhoto={Boolean(photo)}
            issueType={issueType}
            disabled={busy}
            onClick={retryCheck}
          />
          {/* Phones: the result sits right under the button. */}
          <div className="lg:hidden">
            <DetectionPanel variant="inline" {...panelProps} />
          </div>
        </div>

        <fieldset disabled={busy || !canPickIssue} className="space-y-2">
          <legend className="mb-2.5 text-sm font-medium">
            What kind of issue is it?
          </legend>
          <div className="grid grid-cols-3 gap-2.5">
            {REPORTABLE_ISSUES.map((type) => {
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
                    "disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100",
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
            disabled={busy || !photo || !coords || !photoCleared}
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

      {/* Desktop: the result sits beside the photo, level with it. The
          mt-7 matches the gap space-y-7 puts above the photo section. */}
      <aside className="hidden lg:mt-7 lg:block">
        <DetectionPanel variant="aside" {...panelProps} />
      </aside>
    </div>
  );
}

/**
 * The one AI step in the form, so it reads as an action bar rather than
 * another button: what it will do, then what it did.
 */
function FillWithAiButton({
  check,
  hasPhoto,
  issueType,
  disabled,
  onClick,
}: {
  check: PhotoCheck;
  hasPhoto: boolean;
  issueType: IssueType | null;
  disabled?: boolean;
  onClick: () => void;
}) {
  const done = check === "accepted";
  const rejected = check === "rejected";
  const checking = check === "checking";
  const ready = hasPhoto && (check === "idle" || check === "error");

  const title = !hasPhoto
    ? "Fill with AI"
    : checking
      ? "Reading the photo\u2026"
      : done
        ? "Filled from your photo"
        : rejected
          ? "Not a supported issue"
          : check === "error"
            ? "Try Fill with AI again"
            : "Fill with AI";

  const detail = !hasPhoto
    ? "Add a photo first"
    : checking
      ? "Checking for a pothole, garbage or sewage"
      : done
        ? `${issueType ? ISSUE_LABELS[issueType] : "Issue"} detected. Edit anything below.`
        : rejected
          ? "Choose a photo of the problem itself"
          : check === "error"
            ? "Couldn\u2019t check the photo"
            : "Checks the photo and fills in the category and description";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || !ready}
      aria-live="polite"
      className={cx(
        "group relative mt-3 flex w-full items-center gap-3.5 overflow-hidden rounded-2xl border p-3 text-left",
        "transition-[transform,border-color,background-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        ready &&
          "border-primary/40 bg-surface shadow-[var(--shadow-card)] hover:-translate-y-0.5 hover:border-primary hover:shadow-[var(--shadow-lift)] active:translate-y-0 active:scale-[0.99]",
        checking && "border-primary/40 bg-surface",
        done && "border-resolved/35 bg-resolved/[0.06]",
        rejected && "border-border bg-surface-muted",
        !hasPhoto && "border-dashed border-border bg-surface opacity-70",
        "disabled:cursor-default",
      )}
    >
      {checking && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -translate-x-full animate-[shimmer_1.3s_ease-in-out_infinite] bg-[linear-gradient(90deg,transparent,color-mix(in_oklab,var(--primary)_14%,transparent),transparent)]"
        />
      )}
      <span
        className={cx(
          "relative flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors duration-300",
          done
            ? "bg-resolved text-white"
            : rejected
              ? "bg-border text-muted"
              : hasPhoto
                ? "bg-primary text-primary-contrast"
                : "bg-surface-muted text-muted",
        )}
      >
        {checking ? (
          <SparkleIcon className="size-5 animate-pulse" />
        ) : done ? (
          <CheckIcon className="animate-pop size-5" />
        ) : (
          <SparkleIcon
            className={cx(
              "size-5 transition-transform duration-500",
              ready && "group-hover:rotate-[20deg] group-hover:scale-110",
            )}
          />
        )}
      </span>
      <span className="relative min-w-0 flex-1">
        <span className="block text-[0.95rem] font-semibold tracking-tight">{title}</span>
        <span className="mt-0.5 block truncate text-xs text-muted sm:text-sm">{detail}</span>
      </span>
      {ready && (
        <ArrowRightIcon className="relative size-5 shrink-0 text-primary transition-transform duration-300 group-hover:translate-x-1" />
      )}
      {checking && <Spinner className="relative size-5 shrink-0 text-primary" />}
    </button>
  );
}

function SparkleIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5z" />
      <path d="M19 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />
    </svg>
  );
}
