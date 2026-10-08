"use client";

import { useEffect } from "react";

import { AlertIcon } from "@/components/icons";
import { Button, ButtonLink } from "@/components/ui-styles";

/**
 * Catches render and data-fetch failures — most often the API being down,
 * since every page here depends on it.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:px-6">
      <span className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
        <AlertIcon className="size-6" />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">
        Something went wrong
      </h1>
      <p className="mt-2.5 leading-relaxed text-muted">
        We couldn&rsquo;t load this page. The server may be unreachable — check
        that the API is running, then try again.
      </p>
      <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
        <Button onClick={reset}>Try again</Button>
        <ButtonLink href="/" variant="secondary">
          Go home
        </ButtonLink>
      </div>
      {error.digest && (
        <p className="mt-6 font-mono text-xs text-muted/70">
          Reference: {error.digest}
        </p>
      )}
    </div>
  );
}
