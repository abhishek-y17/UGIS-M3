"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { BackButton } from "@/components/BackButton";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { PhoneComingSoon } from "@/components/auth/PhoneComingSoon";
import { LockIcon } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { Button, Card, FieldError, Label, Spinner, inputClass } from "@/components/ui";

const MIN_PASSWORD = 8;

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}

function SignupForm() {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/profile";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) {
      setError(error.message);
      setSubmitting(false);
      return;
    }
    // A project with email confirmation on returns a user but no session —
    // the account exists but can't act yet, so say so rather than silently
    // redirecting to a page that will immediately look logged out.
    if (!data.session) {
      setCheckEmail(true);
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
          className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary"
          aria-hidden
        >
          <LockIcon className="size-6" />
        </div>
        <h1 className="mt-4 text-center text-2xl font-semibold tracking-tight">Sign up</h1>
        <p className="mt-1.5 text-center text-sm text-muted">
          One account gets you reporting, cleanups, and the leaderboard.
        </p>

        {checkEmail ? (
          <p role="status" className="mt-6 text-center text-sm leading-relaxed">
            Almost there — check <span className="font-medium">{email}</span> for a
            confirmation link before logging in.
          </p>
        ) : (
          <>
            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
              <div>
                <Label htmlFor="signup-email">Email</Label>
                <input
                  id="signup-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  disabled={submitting}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <Label htmlFor="signup-password" hint={`at least ${MIN_PASSWORD} characters`}>
                  Password
                </Label>
                <input
                  id="signup-password"
                  type="password"
                  required
                  minLength={MIN_PASSWORD}
                  autoComplete="new-password"
                  value={password}
                  disabled={submitting}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              </div>

              <FieldError>{error}</FieldError>

              <Button type="submit" disabled={submitting} className="w-full">
                {submitting ? <Spinner /> : "Sign up"}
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
          </>
        )}

        <p className="mt-6 text-center text-sm text-muted">
          Already have an account?{" "}
          <Link
            href={`/login?next=${encodeURIComponent(next)}`}
            className="font-medium text-primary hover:underline"
          >
            Log in
          </Link>
        </p>
      </Card>
    </div>
  );
}
