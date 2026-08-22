"use client";

import { useState } from "react";

import { supabase } from "@/lib/supabase";
import { Button, Spinner } from "@/components/ui";

/**
 * Google sign-in (Phase 7, v1 — see docs/AuthDesign.md). Redirects to
 * Supabase's OAuth flow and back to `next` (or `/profile`) once it
 * completes; the client picks the returned session up automatically on
 * load, so there is no callback route to build.
 *
 * Needs a Google OAuth app registered in the Supabase dashboard — a manual,
 * one-time setup step outside this codebase (see docs/AuthDesign.md §
 * "Open setup dependency"). Until that's done, Supabase returns an error and
 * this button surfaces it rather than pretending to succeed.
 */
export function GoogleButton({ next }: { next?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setPending(true);
    setError(null);
    const redirectTo = `${window.location.origin}${next ?? "/profile"}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (error) {
      setError(error.message);
      setPending(false);
    }
    // On success the browser navigates away to Google immediately.
  }

  return (
    <div>
      <Button
        type="button"
        variant="secondary"
        className="w-full"
        disabled={pending}
        onClick={handleClick}
      >
        {pending ? <Spinner /> : <GoogleGlyph />}
        Continue with Google
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-primary">
          {error}
        </p>
      )}
    </div>
  );
}

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-4.5" aria-hidden>
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.57-5.17 3.57-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3c-1.08.72-2.46 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.28A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.56.38-2.28V6.61H1.26A12 12 0 0 0 0 12c0 1.94.46 3.77 1.26 5.39l4.01-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.61l4.01 3.11C6.22 6.88 8.87 4.77 12 4.77Z"
      />
    </svg>
  );
}
