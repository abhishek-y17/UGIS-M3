"use client";

import { useRouter } from "next/navigation";

import { ArrowLeftIcon } from "./icons";

/**
 * Goes back in history when there's somewhere to go back to, and falls back to
 * a known route otherwise.
 *
 * The fallback matters: deep links, a scanned QR, or a refresh can all leave
 * the page as the first entry in history, where `router.back()` would either do
 * nothing or leave the app entirely.
 */
export function BackButton({
  fallback = "/",
  label = "Back",
}: {
  fallback?: string;
  label?: string;
}) {
  const router = useRouter();

  function goBack() {
    // `history.length > 1` isn't reliable across browsers, but combined with a
    // same-origin referrer check it's a good signal that Back stays in-app.
    const cameFromApp =
      typeof document !== "undefined" &&
      document.referrer !== "" &&
      new URL(document.referrer).origin === window.location.origin;

    if (cameFromApp) {
      router.back();
    } else {
      router.push(fallback);
    }
  }

  return (
    <button
      type="button"
      onClick={goBack}
      className="group -ml-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
    >
      <ArrowLeftIcon className="size-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
      {label}
    </button>
  );
}
