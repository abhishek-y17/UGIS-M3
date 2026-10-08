"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { safeNextPath } from "@/lib/authRedirect";
import { demoLogin } from "@/lib/demoAuth";
import { Button, Spinner } from "@/components/ui-styles";

type DemoLoginButtonProps = {
  /** Where the visitor was headed before landing here (already sanitized). */
  next: string;
  /** Where to land when `next` is just the default profile route. */
  landingFallback?: string;
  label?: string;
  className?: string;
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
