"use server";

import { updateTag } from "next/cache";

import { COMPLAINTS_TAG } from "./api";

/**
 * Expire every cached read of the complaint table.
 *
 * The public report endpoints are cached for a minute (see
 * `ComplaintController.PUBLIC_READ`), which is fine for a passer-by and wrong
 * for the person who has just filed a report: they land on the confirmation
 * screen, tap through to the map or the home page, and must see their own
 * report there — not the version of the world from fifty seconds ago.
 *
 * `updateTag` rather than `revalidateTag` precisely because of that: it is the
 * read-your-own-writes variant, so the navigation straight after the submit
 * already sees the new report instead of racing a background refresh.
 * It is only valid inside a Server Action, which is how this is called.
 *
 * Deliberately failure-tolerant at the call site: a report the backend
 * accepted has been filed, and a revalidation that did not land is a stale
 * counter for under a minute, never a lost report.
 */
export async function revalidateReports() {
  updateTag(COMPLAINTS_TAG);
}
