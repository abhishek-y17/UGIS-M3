/**
 * Admin client for the cleanup verification queue (Phase 7 — see
 * docs/AuthDesign.md).
 *
 * No key to type in anymore: `/api/admin/**` requires `ROLE_ADMIN` on the
 * caller's account, and `request()` in `api.ts` already attaches the current
 * session's token to every call. The old `X-Admin-Key` header this file used
 * to send is gone from both ends — see `SecurityConfig` on the backend.
 */

import { request } from "./api";

export type AdminCleanupSummary = {
  cleanupId: string;
  complaintTrackingId: string;
  complaintDescription: string;
  complaintPhotoUrls: string[];
  ownerName: string;
  ownerEmail: string;
  plannedAt: string | null;
  proofPhotoUrl: string | null;
  participantNames: string | null;
  participantCount: number | null;
  acceptedAt: string;
  submittedAt: string | null;
};

export type AdminCleanupPage = {
  items: AdminCleanupSummary[];
  page: number;
  size: number;
  totalItems: number;
  hasMore: boolean;
};

export function fetchPendingCleanups(page = 0, size = 20): Promise<AdminCleanupPage> {
  return request<AdminCleanupPage>(
    `/api/admin/cleanups/pending?page=${page}&size=${size}`,
    { cache: "no-store" },
  );
}

export function verifyCleanup(cleanupId: string): Promise<AdminCleanupSummary> {
  return request<AdminCleanupSummary>(
    `/api/admin/cleanups/${encodeURIComponent(cleanupId)}/verify`,
    { method: "POST" },
  );
}

export function rejectCleanup(cleanupId: string): Promise<AdminCleanupSummary> {
  return request<AdminCleanupSummary>(
    `/api/admin/cleanups/${encodeURIComponent(cleanupId)}/reject`,
    { method: "POST" },
  );
}
