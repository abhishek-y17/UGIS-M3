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
  | "STREETLIGHT"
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
  /** Server-side list fetches opt out of caching so the page never goes stale. */
  cache?: RequestCache;
};

/** Exported so `admin.ts` can reuse the same error handling. */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = { ...options.headers };
  // getSession() reads from memory/localStorage and only hits the network
  // when a refresh is actually due, so this stays cheap on every call.
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? "GET",
      body: options.body,
      headers,
      signal: options.signal,
      cache: options.cache,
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
  signal?: AbortSignal,
): Promise<Complaint> {
  return request<Complaint>("/api/complaints", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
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

export function getComplaint(
  trackingId: string,
  signal?: AbortSignal,
): Promise<Complaint> {
  return request<Complaint>(
    `/api/complaints/${encodeURIComponent(trackingId)}`,
    { signal, cache: "no-store" },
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
    cache: "no-store",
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

export type CleanupInfo = {
  status: CleanupStatus;
  ownerName: string;
  /** Owner-announced cleaning time — full date and time, ISO 8601. */
  plannedAt: string | null;
  proofPhotoUrl: string | null;
  participantNames: string | null;
  participantCount: number | null;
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
  role: "USER" | "ADMIN";
  createdAt: string;
};

/** The logged-in caller's own account (Phase 7). Authenticated — see `request()`. */
export function getProfile(signal?: AbortSignal): Promise<Profile> {
  return request<Profile>("/api/profile", { signal, cache: "no-store" });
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
