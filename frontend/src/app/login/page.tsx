"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { BackButton } from "@/components/BackButton";
import { DemoLoginButton } from "@/components/auth/DemoLoginButton";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { PhoneComingSoon } from "@/components/auth/PhoneComingSoon";
import { LockIcon } from "@/components/icons";
import { authHref, safeNextPath } from "@/lib/authRedirect";
import { supabase } from "@/lib/supabase";
import { Button, Card, FieldError, Label, PasswordInput, Spinner, inputClass } from "@/components/ui";

/**
 * Email+password login. `next` carries where the visitor was headed before
 * being redirected here (see `ReportForm`, `CleanupCard`).
 */
export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(error.message);
      setSubmitting(false);
      return;
    }
    router.push(next);
  }

  return (
    <div className="container-page flex max-w-md flex-1 flex-col py-6 sm:py-10 lg:justify-center lg:py-16">
      <BackButton fallback="/" />

      <Card className="animate-rise mt-4 p-6 sm:p-8">
        <div
          className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary"
          aria-hidden
        >
          <LockIcon className="size-6" />
        </div>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Log in</h1>
        <p className="mt-1.5 text-sm text-muted">
          Reporting and accepting cleanups require an account.
        </p>

        <div className="mt-6">
          <DemoLoginButton next={next} />
        </div>

        <div className="my-5 flex items-center gap-3" aria-hidden>
          <span className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted">or</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          <div>
            <Label htmlFor="login-email">Email</Label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              disabled={submitting}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
            <p className="mt-1.5 text-xs text-muted">
              No real inbox needed — any address works, like you@gmail.com.
            </p>
          </div>
          <div>
            <Label htmlFor="login-password">Password</Label>
            <PasswordInput
              id="login-password"
              required
              autoComplete="current-password"
              value={password}
              disabled={submitting}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
          </div>

          <FieldError>{error}</FieldError>

          <Button type="submit" disabled={submitting} className="w-full">
            {submitting ? <Spinner /> : "Log in"}
          </Button>
        </form>

        <div className="my-5 flex items-center gap-3" aria-hidden>
          <span className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted">or</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <div className="space-y-2.5">
          <GoogleButton next={next} />
          <PhoneComingSoon />
        </div>

        <p className="mt-6 text-sm text-muted">
          Don&rsquo;t have an account?{" "}
          <Link
            href={authHref("/signup", next)}
            className="font-medium text-primary hover:underline"
          >
            Sign up
          </Link>
        </p>
      </Card>
    </div>
  );
}
