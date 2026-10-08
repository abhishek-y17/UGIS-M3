import type { ComplaintStatus, IssueType } from "./api";

export const ISSUE_LABELS: Record<IssueType, string> = {
  POTHOLE: "Pothole",
  GARBAGE: "Garbage",
  SEWAGE: "Sewage",
  DRAINAGE: "Drainage",
  FOOTPATH: "Footpath",
  OTHER: "Other",
};

export const STATUS_LABELS: Record<ComplaintStatus, string> = {
  REPORTED: "Reported",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
};

/** Order the status timeline walks through. */
export const STATUS_SEQUENCE: ComplaintStatus[] = [
  "REPORTED",
  "IN_PROGRESS",
  "RESOLVED",
];

/**
 * Compact relative time — "7h ago", "2d ago".
 *
 * Deliberately not `Intl.RelativeTimeFormat` on its own: this must produce the
 * same string on the server and the client, or React logs a hydration
 * mismatch. Callers render it only after mount, or pass a stable `now`.
 */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";

  const seconds = Math.max(0, Math.floor((now - then) / 1000));
  if (seconds < 60) return "just now";

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;

  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;

  return `${Math.floor(months / 12)}y ago`;
}

/** Full timestamp for tooltips and detail views. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

/**
 * Like {@link formatDateTime}, but always on a 12-hour clock with an
 * uppercase AM/PM marker (e.g. "12 Jun 2026, 4:30 PM"). Used across the
 * cleanup flow, where times are shown to citizens deciding whether to join.
 */
export function formatDateTime12(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  })
    .formatToParts(date)
    .map((part) =>
      part.type === "dayPeriod" ? part.value.toUpperCase() : part.value,
    )
    .join("");
}

/**
 * A bare calendar date (e.g. a planned cleanup date), not an instant.
 * Formatted in UTC deliberately: the value has no time-of-day or timezone of
 * its own, so converting it to `Asia/Kolkata` the way `formatDateTime` does
 * for real timestamps could shift it a day either way.
 */
export function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

export function formatCoords(lat: number, lng: number): string {
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

/**
 * Normalises what a user types into the tracking field. They paste with
 * spaces, lose the hyphen, or type lowercase — all should resolve.
 */
export function normaliseTrackingId(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (!cleaned) return "";
  if (cleaned.startsWith("BLR-")) return cleaned;
  if (cleaned.startsWith("BLR")) return `BLR-${cleaned.slice(3)}`;
  return `BLR-${cleaned}`;
}

export function isPlausibleTrackingId(value: string): boolean {
  return /^BLR-[0-9A-Z]{6}$/.test(value);
}
