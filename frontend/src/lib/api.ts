/**
 * Typed client for the Spring Boot API.
 *
 * Every call funnels through `request()` so error handling is identical
 * everywhere: the backend's `{message, fieldErrors}` shape is turned into an
 * `ApiError` the UI can render inline. `request()` also attaches the current
 * Supabase session's access token when one exists (Phase 7) — unconditionally,
 * since a token on a public GET is harmless and the backend only checks it on
 * routes that require it.
 */
import { supabase } from "./supabase";

/**
 * In the browser the API is same-origin: `next.config.ts` rewrites `/api/*` to
 * the backend. That's what makes the app work from a phone on the LAN — an
 * absolute `localhost` URL would resolve to the phone itself.
 *
 * On the server there is no origin to be relative to, so the real backend
 * address is used for the server-to-server hop.
 *
 * `NEXT_PUBLIC_API_BASE_URL` remains an override for deployments where the API
 * lives on a different domain.
 */
export const API_BASE =
  typeof window === "undefined"
    ? (process.env.INTERNAL_API_URL ?? "http://localhost:8080")
    : (process.env.NEXT_PUBLIC_API_BASE_URL ?? "");

export type IssueType =
  | "POTHOLE"
  | "GARBAGE"
  | "SEWAGE"
  | "DRAINAGE"
  | "FOOTPATH"
  | "OTHER";

export type ComplaintStatus = "REPORTED" | "IN_PROGRESS" | "RESOLVED";

export type Complaint = {
  trackingId: string;
  description: string;
  issueType: IssueType;
  status: ComplaintStatus;
  latitude: number;
  longitude: number;
  addressText: string | null;
  /** e.g. "Ward 25 — Ashokanagar, West Zone 1" — null outside every ward, or not yet routed. */
  wardLabel: string | null;
  photoUrls: string[];
  createdAt: string;
  updatedAt: string;
};

export type ComplaintSummary = {
  trackingId: string;
  issueType: IssueType;
  status: ComplaintStatus;
  latitude: number;
  longitude: number;
  addressText: string | null;
  wardLabel: string | null;
  thumbnailUrl: string | null;
  createdAt: string;
};

export type ComplaintPage = {
  items: ComplaintSummary[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
  hasMore: boolean;
};

export type ComplaintIssueStats = {
  issueType: IssueType;
  total: number;
  active: number;
  reported: number;
  inProgress: number;
  resolved: number;
};

export type ComplaintStats = {
  total: number;
  reported: number;
  inProgress: number;
  resolved: number;
  byIssue: ComplaintIssueStats[];
};

type LegacyComplaintStats = {
  total?: number;
  REPORTED?: number;
  IN_PROGRESS?: number;
  RESOLVED?: number;
};

function isComplaintStats(value: ComplaintStats | LegacyComplaintStats): value is ComplaintStats {
  return "byIssue" in value && Array.isArray(value.byIssue);
}

export type Hotspot = {
  reportCount: number;
  openCount: number;
  dominantIssue: IssueType;
  latestAt: string;
  radiusMeters: number;
  lat: number;
  lng: number;
};

type HotspotFeatureCollection = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    geometry: { type: "Point"; coordinates: [number, number] };
    properties: {
      reportCount: number;
      openCount: number;
      dominantIssue: IssueType;
      latestAt: string;
      radiusMeters: number;
    };
  }[];
};

export type CreateComplaintInput = {
  description: string;
  issueType: IssueType;
  latitude: number;
  longitude: number;
  addressText?: string;
  /**
   * The street label the picker already reverse-geocoded for this point, used
   * server-side as a fallback when `addressText` (the typed landmark) is
   * blank — see `ComplaintService.resolveAddressText`. Never overrides a
   * typed landmark.
   */
  geocodedAddress?: string;
};

export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string>;

  constructor(
    message: string,
    status: number,
    fieldErrors: Record<string, string> = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }

  /** True when the API was unreachable rather than returning an error. */
  get isNetworkError() {
    return this.status === 0;
  }
}

type RequestOptions = {
  method?: string;
  body?: BodyInit | null;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Self-scoped reads pass "no-store" — see the note on `revalidate`. */
  cache?: RequestCache;
  /**
   * Seconds a *public* read may be reused for. Set on the getters whose
   * responses are identical for every caller; a shared cache holding a
   * self-scoped response would serve one citizen's data to the next, so
   * anything derived from the caller's token stays on `cache: "no-store"`.
   */
  revalidate?: number;
  /** Cache tags, so a submit can expire exactly what it invalidated. */
  tags?: string[];
};

/** Exported so `admin.ts` can reuse the same error handling. */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = { ...options.headers };
  // Browser only. The session lives in localStorage, so on the server there is
  // never one to find — asking was pure overhead on every server-rendered
  // fetch. Skipping it also guarantees no Authorization header reaches a
  // response marked public, which is what keeps those cacheable at the edge.
  if (typeof window !== "undefined") {
    // getSession() reads from memory/localStorage and only hits the network
    // when a refresh is actually due, so this stays cheap on every call.
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? "GET",
      body: options.body,
      headers,
      signal: options.signal,
      cache: options.cache,
      next:
        options.revalidate === undefined && options.tags === undefined
          ? undefined
          : { revalidate: options.revalidate, tags: options.tags },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(
      "Could not reach the server. Check your connection and try again.",
      0,
    );
  }

  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      // Non-JSON error body (a proxy page, say) — fall through to status text.
    }
  }

  if (!res.ok) {
    const body = (payload ?? {}) as {
      message?: string;
      fieldErrors?: Record<string, string>;
    };
    throw new ApiError(
      body.message ?? `Request failed (${res.status})`,
      res.status,
      body.fieldErrors ?? {},
    );
  }

  return payload as T;
}

export function createComplaint(
  input: CreateComplaintInput,
  photo: File,
  signal?: AbortSignal,
): Promise<Complaint> {
  const form = new FormData();
  // The JSON fields ride in a `report` part typed application/json so the
  // backend binds them to CreateComplaintRequest; the photo is a required
  // second part. Content-Type is left unset — the browser sets the multipart
  // boundary. See uploadComplaintPhoto for the same pattern.
  form.append(
    "report",
    new Blob([JSON.stringify(input)], { type: "application/json" }),
  );
  form.append("file", photo);
  return request<Complaint>("/api/complaints", {
    method: "POST",
    body: form,
    signal,
  });
}

export function uploadComplaintPhoto(
  trackingId: string,
  file: File,
  signal?: AbortSignal,
): Promise<Complaint> {
  const form = new FormData();
  form.append("file", file);
  // Content-Type is deliberately unset — the browser adds the multipart
  // boundary, and setting it manually breaks the upload.
  return request<Complaint>(
    `/api/complaints/${encodeURIComponent(trackingId)}/photo`,
    { method: "POST", body: form, signal },
  );
}

/**
 * `accepted`: the photo shows one of the reportable issues (REPORTABLE_ISSUES).
 * `rejected`: the photo was checked and shows something else - it can't be filed.
 * `error`: the photo couldn't be checked at all (service down, bad upload).
 */
export type ClassificationStatus = "accepted" | "rejected" | "error";

/** The categories a citizen can file today; the rest are legacy map data. */
export const REPORTABLE_ISSUES: IssueType[] = ["POTHOLE", "GARBAGE", "SEWAGE"];

export function isReportableIssue(value: unknown): value is IssueType {
  return REPORTABLE_ISSUES.includes(value as IssueType);
}

/**
 * Why a check didn't end in `accepted`: `not_supported` / `low_confidence`
 * for a rejected photo, `bad_image` / `unavailable` for an error.
 */
export type ClassificationReason =
  | "not_supported"
  | "low_confidence"
  | "bad_image"
  | "unavailable";

/**
 * Where one issue sits in the photo. The box is a fraction (0..1) of the
 * image's width and height from its top-left corner, so it can be drawn with
 * CSS percentages over the photo at any size.
 */
export type Detection = {
  issueType: IssueType;
  confidence: number;
  box: { x: number; y: number; width: number; height: number };
};

export type Classification = {
  status: ClassificationStatus;
  reason: ClassificationReason | null;
  issueType: IssueType;
  severity: "low" | "medium" | "high";
  confidence: number;
  title: string;
  description: string;
  suggestedDepartment: string;
  needsManualReview?: boolean;
  /** Only ever non-empty for an `accepted` photo. */
  detections: Detection[];
};

type RawClassification = Partial<Omit<Classification, "detections" | "reason">> & {
  issue_type?: string;
  suggested_department?: string;
  needs_manual_review?: boolean;
  reason?: unknown;
  detections?: unknown;
};

const CLASSIFICATION_ISSUES: Record<string, IssueType> = {
  trash_dump: "GARBAGE",
  garbage: "GARBAGE",
  pothole: "POTHOLE",
  sewage_issue: "SEWAGE",
  sewage: "SEWAGE",
};

function normalizeClassificationIssue(value: unknown): IssueType {
  const key = String(value ?? "").trim().toLowerCase();
  return CLASSIFICATION_ISSUES[key] ?? "OTHER";
}

function normalizeClassificationSeverity(value: unknown): Classification["severity"] {
  const severity = String(value ?? "").trim().toLowerCase();
  return severity === "medium" || severity === "high" ? severity : "low";
}

function normalizeClassificationStatus(
  value: RawClassification,
  issueType: IssueType,
): ClassificationStatus {
  if (value.status === "accepted" || value.status === "rejected" || value.status === "error") {
    // Never trust "accepted" for a category the form can't file.
    return value.status === "accepted" && !isReportableIssue(issueType)
      ? "rejected"
      : value.status;
  }
  return isReportableIssue(issueType) ? "accepted" : "rejected";
}

const CLASSIFICATION_REASONS: Record<
  Exclude<ClassificationStatus, "accepted">,
  ClassificationReason[]
> = {
  rejected: ["not_supported", "low_confidence"],
  error: ["bad_image", "unavailable"],
};

function normalizeClassificationReason(
  value: unknown,
  status: ClassificationStatus,
): ClassificationReason | null {
  if (status === "accepted") return null;
  const allowed = CLASSIFICATION_REASONS[status];
  return allowed.includes(value as ClassificationReason)
    ? (value as ClassificationReason)
    : allowed[0];
}

function fraction(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1
    ? value
    : null;
}

/** Drops any box that couldn't be drawn inside the photo. */
function normalizeDetections(value: unknown): Detection[] {
  if (!Array.isArray(value)) return [];
  const detections: Detection[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as { issueType?: unknown; confidence?: unknown; box?: unknown };
    const issueType = normalizeClassificationIssue(raw.issueType);
    if (!isReportableIssue(issueType)) continue;
    const box = (raw.box ?? {}) as Record<string, unknown>;
    const x = fraction(box.x);
    const y = fraction(box.y);
    const width = fraction(box.width);
    const height = fraction(box.height);
    if (x === null || y === null || width === null || height === null) continue;
    if (width <= 0 || height <= 0 || x + width > 1.001 || y + height > 1.001) continue;
    detections.push({
      issueType,
      confidence: fraction(raw.confidence) ?? 0,
      box: { x, y, width: Math.min(width, 1 - x), height: Math.min(height, 1 - y) },
    });
  }
  return detections;
}

function normalizeClassification(value: RawClassification): Classification {
  const issueType = normalizeClassificationIssue(value.issueType ?? value.issue_type);
  const status = normalizeClassificationStatus(value, issueType);
  return {
    status,
    reason: normalizeClassificationReason(value.reason, status),
    issueType,
    severity: normalizeClassificationSeverity(value.severity),
    confidence: typeof value.confidence === "number" ? value.confidence : 0,
    title: status === "accepted" ? String(value.title ?? "").trim() : "",
    // Only an accepted photo's description is ever shown to the citizen.
    description: status === "accepted" ? String(value.description ?? "").trim() : "",
    suggestedDepartment: String(
      value.suggestedDepartment ?? value.suggested_department ?? "General Municipal Services",
    ).trim(),
    needsManualReview: status !== "accepted",
    // Like the text, boxes are only shown for an accepted photo.
    detections: status === "accepted" ? normalizeDetections(value.detections) : [],
  };
}

/** Send a photo to the ML service for auto-classification. */
export async function classifyPhoto(file: File, signal?: AbortSignal): Promise<Classification> {
  const form = new FormData();
  form.append("image", file); // the ml-service reads the field named "image"
  // Content-Type unset on purpose - the browser sets the multipart boundary.
  const result = await request<RawClassification>("/ml/classify", {
    method: "POST",
    body: form,
    signal,
  });
  return normalizeClassification(result);
}

/**
 * Cache tag for everything derived from the complaint table.
 *
 * A citizen who has just filed a report must see it immediately, not in up to
 * a minute — so the submit path expires this tag rather than waiting the
 * window out. See `revalidateReports()` in `lib/revalidate.ts`.
 */
export const COMPLAINTS_TAG = "complaints";

export function getComplaint(
  trackingId: string,
  signal?: AbortSignal,
): Promise<Complaint> {
  return request<Complaint>(
    `/api/complaints/${encodeURIComponent(trackingId)}`,
    { signal, revalidate: 60, tags: [COMPLAINTS_TAG] },
  );
}

export function listComplaints(
  params: { page?: number; size?: number; status?: ComplaintStatus } = {},
  signal?: AbortSignal,
): Promise<ComplaintPage> {
  const query = new URLSearchParams();
  if (params.page != null) query.set("page", String(params.page));
  if (params.size != null) query.set("size", String(params.size));
  if (params.status) query.set("status", params.status);
  const qs = query.toString();
  return request<ComplaintPage>(`/api/complaints${qs ? `?${qs}` : ""}`, {
    signal,
    revalidate: 60,
    tags: [COMPLAINTS_TAG],
  });
}

export async function getComplaintStats(signal?: AbortSignal): Promise<ComplaintStats> {
  const stats = await request<ComplaintStats | LegacyComplaintStats>("/api/complaints/stats", {
    signal,
    revalidate: 60,
    tags: [COMPLAINTS_TAG],
  });
  if (isComplaintStats(stats)) return stats;

  const legacy = stats as LegacyComplaintStats;

  return {
    total: legacy.total ?? 0,
    reported: legacy.REPORTED ?? 0,
    inProgress: legacy.IN_PROGRESS ?? 0,
    resolved: legacy.RESOLVED ?? 0,
    byIssue: [],
  };
}

export async function getHotspots(
  params: { radiusMeters?: number; minReports?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<Hotspot[]> {
  const query = new URLSearchParams({
    radiusMeters: String(params.radiusMeters ?? 150),
    minReports: String(params.minReports ?? 2),
    limit: String(params.limit ?? 50),
  });

  const collection = await request<HotspotFeatureCollection>(
    `/api/complaints/hotspots?${query}`,
    { signal, revalidate: 60, tags: [COMPLAINTS_TAG] },
  );

  return collection.features.map((feature) => {
    const [lng, lat] = feature.geometry.coordinates;
    const props = feature.properties;
    return {
      reportCount: props.reportCount,
      openCount: props.openCount,
      dominantIssue: props.dominantIssue,
      latestAt: props.latestAt,
      radiusMeters: props.radiusMeters,
      lat,
      lng,
    };
  });
}

/** The signed-in caller's own reports (Phase 7's "my activity"). Authenticated, self-scoped. */
export function getMyComplaints(
  params: { page?: number; size?: number } = {},
  signal?: AbortSignal,
): Promise<ComplaintPage> {
  const query = new URLSearchParams();
  if (params.page != null) query.set("page", String(params.page));
  if (params.size != null) query.set("size", String(params.size));
  const qs = query.toString();
  return request<ComplaintPage>(`/api/complaints/mine${qs ? `?${qs}` : ""}`, {
    signal,
    cache: "no-store",
  });
}

export type CleanupStatus = "ACCEPTED" | "PROOF_SUBMITTED" | "VERIFIED" | "REJECTED";
export type CleanupParticipantStatus = "INVITED" | "REQUESTED" | "APPROVED" | "REJECTED";

export type CleanupParticipant = {
  id: string;
  userId: string;
  name: string;
  status: CleanupParticipantStatus;
};

export type CleanupInfo = {
  status: CleanupStatus;
  ownerUserId: string;
  ownerName: string;
  /** Owner-announced cleaning time — full date and time, ISO 8601. */
  plannedAt: string | null;
  proofPhotoUrl: string | null;
  participantNames: string | null;
  participantCount: number | null;
  participants: CleanupParticipant[];
  acceptedAt: string;
  submittedAt: string | null;
  verifiedAt: string | null;
};

export type AcceptCleanupInput = {
  /** ISO 8601 datetime — see CleanupInfo.plannedAt. */
  plannedAt?: string;
};

export type SubmitCleanupProofInput = {
  file: File;
  /**
   * Comma-separated names. The count shown afterward is always derived from
   * this list server-side — there is no separate count to submit, so the two
   * can never disagree (see CleanupService).
   */
  participantNames?: string;
};

export type MyCleanupSummary = {
  complaintTrackingId: string;
  complaintIssueType: IssueType;
  complaintStatus: ComplaintStatus;
  wardLabel: string | null;
  cleanupStatus: CleanupStatus;
  participantStatus: CleanupParticipantStatus;
  owner: boolean;
  plannedAt: string | null;
  participantCount: number | null;
  acceptedAt: string;
  submittedAt: string | null;
  verifiedAt: string | null;
};

export type MyCleanupPage = {
  items: MyCleanupSummary[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
  hasMore: boolean;
};

/** Cleanups the signed-in caller owns (Phase 7's "my activity"). Authenticated, self-scoped. */
export function getMyCleanups(
  params: { page?: number; size?: number } = {},
  signal?: AbortSignal,
): Promise<MyCleanupPage> {
  const query = new URLSearchParams();
  if (params.page != null) query.set("page", String(params.page));
  if (params.size != null) query.set("size", String(params.size));
  const qs = query.toString();
  return request<MyCleanupPage>(`/api/cleanups/mine${qs ? `?${qs}` : ""}`, {
    signal,
    cache: "no-store",
  });
}

/** The complaint's latest cleanup attempt, or `undefined` if there has never been one. */
export function getCleanup(
  trackingId: string,
  signal?: AbortSignal,
): Promise<CleanupInfo | undefined> {
  return request<CleanupInfo | undefined>(
    `/api/complaints/${encodeURIComponent(trackingId)}/cleanup`,
    { signal, cache: "no-store" },
  );
}

export function acceptCleanup(
  trackingId: string,
  input: AcceptCleanupInput,
  signal?: AbortSignal,
): Promise<CleanupInfo> {
  return request<CleanupInfo>(
    `/api/complaints/${encodeURIComponent(trackingId)}/cleanup/accept`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    },
  );
}

export function applyForCleanup(
  trackingId: string,
  signal?: AbortSignal,
): Promise<CleanupInfo> {
  return request<CleanupInfo>(
    `/api/complaints/${encodeURIComponent(trackingId)}/cleanup/apply`,
    { method: "POST", signal },
  );
}

export function inviteCleanupParticipant(
  trackingId: string,
  username: string,
  signal?: AbortSignal,
): Promise<CleanupInfo> {
  return request<CleanupInfo>(
    `/api/complaints/${encodeURIComponent(trackingId)}/cleanup/participants`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username }),
      signal,
    },
  );
}

export function acceptCleanupInvite(
  trackingId: string,
  signal?: AbortSignal,
): Promise<CleanupInfo> {
  return request<CleanupInfo>(
    `/api/complaints/${encodeURIComponent(trackingId)}/cleanup/participants/me/accept`,
    { method: "POST", signal },
  );
}

export function decideCleanupParticipant(
  trackingId: string,
  participantId: string,
  decision: "approve" | "reject",
  signal?: AbortSignal,
): Promise<CleanupInfo> {
  return request<CleanupInfo>(
    `/api/complaints/${encodeURIComponent(trackingId)}/cleanup/participants/${encodeURIComponent(participantId)}/${decision}`,
    { method: "POST", signal },
  );
}

export function submitCleanupProof(
  trackingId: string,
  input: SubmitCleanupProofInput,
  signal?: AbortSignal,
): Promise<CleanupInfo> {
  const form = new FormData();
  form.append("file", input.file);
  if (input.participantNames) form.append("participantNames", input.participantNames);
  // Content-Type is deliberately unset — see uploadComplaintPhoto above.
  return request<CleanupInfo>(
    `/api/complaints/${encodeURIComponent(trackingId)}/cleanup/proof`,
    { method: "POST", body: form, signal },
  );
}

export type Profile = {
  id: string;
  email: string;
  name: string;
  username: string;
  role: "USER" | "ADMIN";
  createdAt: string;
};

/** The logged-in caller's own account (Phase 7). Authenticated — see `request()`. */
export function getProfile(signal?: AbortSignal): Promise<Profile> {
  return request<Profile>("/api/profile", { signal, cache: "no-store" });
}

export type UsernameAvailability = {
  username: string;
  available: boolean;
  valid: boolean;
  status: "AVAILABLE" | "TAKEN" | "INVALID" | "BLOCKED";
  message: string;
};

export function checkUsername(
  username: string,
  signal?: AbortSignal,
): Promise<UsernameAvailability> {
  return request<UsernameAvailability>(
    `/api/usernames/check?username=${encodeURIComponent(username)}`,
    { signal, cache: "no-store" },
  );
}

export type MyPoints = {
  totalPoints: number;
  tier: "ROOKIE" | "CONTRIBUTOR" | "GUARDIAN" | "CHAMPION";
};

/** The logged-in caller's current points total and tier. Authenticated. */
export function getMyPoints(signal?: AbortSignal): Promise<MyPoints> {
  return request<MyPoints>("/api/points/me", { signal, cache: "no-store" });
}

/**
 * URL for a photo path returned by the API.
 *
 * The backend returns paths like `/uploads/2026/08/01/x.jpg`, which the browser
 * resolves against the page origin and Next proxies to the backend. Kept
 * relative so the same markup works on localhost, on a phone, and in
 * production — and so server and client render identical `src` attributes.
 */
export function photoUrl(url: string): string {
  return url;
}
