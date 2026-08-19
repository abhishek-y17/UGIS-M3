"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import {
  ApiError,
  createComplaint,
  uploadComplaintPhoto,
  type IssueType,
} from "@/lib/api";
import { peekPlace } from "@/lib/geo";
import { ISSUE_LABELS } from "@/lib/format";
import { AlertIcon, CheckIcon } from "./icons";
import { LocationPicker, type Coords } from "./LocationPicker";
import { PhotoPicker } from "./PhotoPicker";
import {
  Button,
  FieldError,
  Label,
  cx,
  inputClass,
  Spinner,
} from "./ui";

const ISSUE_ORDER: IssueType[] = [
  "POTHOLE",
  "GARBAGE",
  "SEWAGE",
  "DRAINAGE",
  "STREETLIGHT",
  "OTHER",
];

const MIN_DESCRIPTION = 10;
const MAX_DESCRIPTION = 2000;

type Submitting =
  | { phase: "idle" }
  | { phase: "creating" }
  | { phase: "uploading" };

export function ReportForm() {
  const router = useRouter();

  const [issueType, setIssueType] = useState<IssueType>("POTHOLE");
  const [description, setDescription] = useState("");
  const [addressText, setAddressText] = useState("");
  const [reporterName, setReporterName] = useState("");
  const [reporterPhone, setReporterPhone] = useState("");
  const [coords, setCoords] = useState<Coords | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState<Submitting>({ phase: "idle" });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  const busy = submitting.phase !== "idle";

  function validate() {
    const errors: Record<string, string> = {};
    const trimmed = description.trim();
    if (trimmed.length < MIN_DESCRIPTION) {
      errors.description = `Please add at least ${MIN_DESCRIPTION} characters so the issue is clear.`;
    } else if (trimmed.length > MAX_DESCRIPTION) {
      errors.description = `That's longer than ${MAX_DESCRIPTION} characters.`;
    }
    if (!coords) {
      errors.location = "We need your location to place this report on the map.";
    }
    if (reporterPhone.trim() && !/^\+?[0-9]{10,15}$/.test(reporterPhone.trim())) {
      errors.reporterPhone = "Enter a valid phone number, or leave it blank.";
    }
    return errors;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;

    setFormError(null);
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (!coords) return; // validate() guarantees this; keeps TypeScript happy.

    try {
      setSubmitting({ phase: "creating" });
      // The picker already reverse-geocoded this point for display; reusing
      // that cached result here (rather than the backend making its own
      // Nominatim call) is what lets the fallback be free of both latency and
      // a race against geocoding still being in flight. `peekPlace` returns
      // `undefined` if it never resolved — the backend's ward/zone fallback
      // covers that case.
      const geocoded = peekPlace(coords.latitude, coords.longitude);
      const created = await createComplaint({
        description: description.trim(),
        issueType,
        latitude: coords.latitude,
        longitude: coords.longitude,
        addressText: addressText.trim() || undefined,
        geocodedAddress: geocoded?.label || undefined,
        reporterName: reporterName.trim() || undefined,
        reporterPhone: reporterPhone.trim() || undefined,
      });

      // The report exists now. A failed photo upload must not lose it, so the
      // user still gets their tracking ID either way.
      if (photo) {
        setSubmitting({ phase: "uploading" });
        try {
          await uploadComplaintPhoto(created.trackingId, photo);
        } catch {
          router.push(
            `/report/submitted/${created.trackingId}?photo=failed`,
          );
          return;
        }
      }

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
                  // min-h-14 keeps every tile a comfortable thumb target; the
                  // selected tile is filled rather than tinted so the choice is
                  // unambiguous on a phone screen in daylight.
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
      </fieldset>

      <div>
        <span className="mb-1.5 block text-sm font-medium">Photo</span>
        <PhotoPicker onChange={setPhoto} disabled={busy} />
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-medium">Location</span>
        <LocationPicker value={coords} onChange={setCoords} />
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

      <details className="group rounded-2xl border border-border bg-surface-muted/50 p-4">
        <summary className="cursor-pointer list-none text-sm font-medium marker:hidden">
          <span className="flex items-center justify-between">
            Your details
            <span className="text-xs font-normal text-muted">
              optional — for updates
            </span>
          </span>
        </summary>
        <div className="mt-4 space-y-4">
          <div>
            <Label htmlFor="reporterName">Name</Label>
            <input
              id="reporterName"
              type="text"
              value={reporterName}
              disabled={busy}
              maxLength={120}
              autoComplete="name"
              onChange={(e) => setReporterName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <Label htmlFor="reporterPhone">Phone</Label>
            <input
              id="reporterPhone"
              type="tel"
              inputMode="tel"
              value={reporterPhone}
              disabled={busy}
              autoComplete="tel"
              aria-invalid={Boolean(fieldErrors.reporterPhone)}
              onChange={(e) => setReporterPhone(e.target.value)}
              placeholder="+91…"
              className={inputClass}
            />
            <FieldError>{fieldErrors.reporterPhone}</FieldError>
          </div>
          <p className="text-xs leading-relaxed text-muted">
            Reports are anonymous unless you add a phone number. It is only used
            to link your reports together.
          </p>
        </div>
      </details>

      <div className="sticky bottom-0 -mx-4 border-t border-border bg-background/90 px-4 py-3 backdrop-blur-md sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
        <Button
          type="submit"
          size="lg"
          disabled={busy}
          className="w-full"
        >
          {busy && <Spinner />}
          {submitting.phase === "creating"
            ? "Submitting…"
            : submitting.phase === "uploading"
              ? "Uploading photo…"
              : "Submit report"}
        </Button>
      </div>
    </form>
  );
}
