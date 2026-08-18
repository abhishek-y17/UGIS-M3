/**
 * The v1 admin client — a shared key sent as `X-Admin-Key`, not a login.
 *
 * There is no auth system in this app yet (Phase 7). Every call here hits
 * `/api/admin/**`, which the backend rejects outright without the header
 * matching `app.admin.key` — see `AdminKeyInterceptor`. The key itself lives
 * only in the admin page's React state, typed in fresh each visit rather than
 * persisted anywhere: not a substitute for real access control before this is
 * ever deployed, just a stopgap that avoids leaving an even longer-lived copy
 * sitting in the browser.
 */

import { request } from "./api";

export type AdminCleanupSummary = {
  cleanupId: string;
  complaintTrackingId: string;
  complaintDescription: string;
  complaintPhotoUrls: string[];
  ownerName: string;
  ownerPhone: string;
  plannedDate: string | null;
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

export function fetchPendingCleanups(
  adminKey: string,
  page = 0,
  size = 20,
): Promise<AdminCleanupPage> {
  return request<AdminCleanupPage>(
    `/api/admin/cleanups/pending?page=${page}&size=${size}`,
    { headers: { "X-Admin-Key": adminKey }, cache: "no-store" },
  );
}

export function verifyCleanup(
  adminKey: string,
  cleanupId: string,
): Promise<AdminCleanupSummary> {
  return request<AdminCleanupSummary>(
    `/api/admin/cleanups/${encodeURIComponent(cleanupId)}/verify`,
    { method: "POST", headers: { "X-Admin-Key": adminKey } },
  );
}

export function rejectCleanup(
  adminKey: string,
  cleanupId: string,
): Promise<AdminCleanupSummary> {
  return request<AdminCleanupSummary>(
    `/api/admin/cleanups/${encodeURIComponent(cleanupId)}/reject`,
    { method: "POST", headers: { "X-Admin-Key": adminKey } },
  );
}
