"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { safeNextPath } from "@/lib/authRedirect";
import { demoLogin } from "@/lib/demoAuth";
import { ArrowRightIcon } from "@/components/icons";
import { Button, Spinner } from "@/components/ui-styles";

type DemoLoginButtonProps = {
  /** Where the visitor was headed before landing here (already sanitized). */
  next: string;
  /** Where to land when `next` is just the default profile route. */
  landingFallback?: string;
  label?: string;
  className?: string;
  /** `link` is a quiet text action for pages that already have a primary CTA. */
  variant?: "button" | "link";
};

/**
 * Prominent one-click login for evaluators. Each browser keeps its own
 * persistent demo citizen — see `demoLogin` in `lib/demoAuth.ts`. Never an
 * admin account.
 */
export function DemoLoginButton({
  next,
  landingFallback = "/map",
  label = "Continue as demo citizen",
  className,
  variant = "button",
}: DemoLoginButtonProps) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setSubmitting(true);
    setError(null);
    const result = await demoLogin();
    if (!result.ok) {
      setError(result.error);
      setSubmitting(false);
      return;
    }
    // A fresh demo citizen has nothing on /profile yet — send them to the map.
    const target = next === "/profile" ? landingFallback : safeNextPath(next);
    router.push(target);
  }

  if (variant === "link") {
    return (
      <div className={className}>
        <button
          type="button"
          disabled={submitting}
          onClick={handleClick}
          className="group inline-flex items-center gap-1.5 text-sm font-medium text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline disabled:opacity-60"
        >
          {submitting && <Spinner className="size-4" />}
          {label}
          <ArrowRightIcon className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </button>
        <p className="mt-1 text-xs text-muted">
          No account needed. This browser keeps its own demo citizen.
        </p>
        {error && (
          <p role="alert" className="mt-2 text-sm text-primary">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={className}>
      <Button
        type="button"
        size="lg"
        disabled={submitting}
        className="w-full"
        onClick={handleClick}
      >
        {submitting ? <Spinner /> : label}
      </Button>

      <p className="mt-2.5 text-center text-xs text-muted">
        No account needed — this browser keeps its own demo citizen.
      </p>

      {error && (
        <p role="alert" className="mt-2 text-center text-sm text-primary">
          {error}
        </p>
      )}
    </div>
  );
}
