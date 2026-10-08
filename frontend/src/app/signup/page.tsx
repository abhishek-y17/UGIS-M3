"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { BackButton } from "@/components/BackButton";
import { DemoLoginButton } from "@/components/auth/DemoLoginButton";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { PhoneComingSoon } from "@/components/auth/PhoneComingSoon";
import { CheckIcon, LockIcon } from "@/components/icons";
import { authHref, safeNextPath } from "@/lib/authRedirect";
import { supabase } from "@/lib/supabase";
import { ApiError, checkUsername, type UsernameAvailability } from "@/lib/api";
import { Button, Card, FieldError, Label, PasswordInput, Spinner, inputClass } from "@/components/ui";

const MIN_PASSWORD = 8;
const MIN_USERNAME = 4;
const MAX_USERNAME = 24;
const USERNAME_ALLOWED = /^[A-Za-z0-9_]+$/;

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}

type UsernameCheckState =
  | { state: "idle"; message: string | null }
  | { state: "checking"; message: string }
  | { state: "available"; message: string }
  | { state: "unavailable"; message: string };

function usernameReadyState(raw: string): UsernameCheckState {
  const value = raw.trim().replace(/^@/, "");
  if (!value) return { state: "idle", message: null };
  if (value.length < MIN_USERNAME) {
    return { state: "unavailable", message: `Use at least ${MIN_USERNAME} characters.` };
  }
  if (value.length > MAX_USERNAME) {
    return { state: "unavailable", message: `Use ${MIN_USERNAME}-${MAX_USERNAME} characters.` };
  }
  if (!USERNAME_ALLOWED.test(value)) {
    return { state: "unavailable", message: "Use only letters, numbers, and underscores." };
  }
  return { state: "checking", message: "Checking username..." };
}

function SignupForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"));

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);
  const [usernameCheck, setUsernameCheck] = useState<UsernameCheckState>({
    state: "idle",
    message: null,
  });

  useEffect(() => {
    const value = username.trim();
    const nextState = usernameReadyState(value);
    if (nextState.state !== "checking") {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      checkUsername(value, controller.signal)
        .then((result: UsernameAvailability) => {
          setUsernameCheck({
            state: result.available ? "available" : "unavailable",
            message: result.message,
          });
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setUsernameCheck({
            state: "unavailable",
            message:
              err instanceof ApiError && err.status === 404
                ? "Username check is not available. Restart the backend."
                : "Could not check this username. Try again.",
          });
        });
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [username]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim()) {
      setError("Full name is required.");
      return;
    }
    if (usernameCheck.state !== "available") {
      setError("Choose an available username first.");
      return;
    }
    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const normalizedUsername = username.trim().replace(/^@/, "");
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName.trim(),
          username: normalizedUsername,
        },
      },
    });
    if (error) {
      setError(error.message);
      setSubmitting(false);
      return;
    }
    // Some Supabase projects return a user but no session from signUp. Try the
    // password once before falling back to the email-confirmation message.
    if (!data.session) {
      const login = await supabase.auth.signInWithPassword({ email, password });
      if (!login.error) {
        router.push(next);
        return;
      }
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
          className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary"
          aria-hidden
        >
          <LockIcon className="size-6" />
        </div>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Sign up</h1>
        <p className="mt-1.5 text-sm text-muted">
          One account gets you reporting, cleanups, and the leaderboard.
        </p>

        {checkEmail ? (
          <p role="status" className="mt-6 text-sm leading-relaxed">
            Almost there - check <span className="font-medium">{email}</span> for a
            confirmation link before logging in.
          </p>
        ) : (
          <>
          <div className="mt-6">
            <DemoLoginButton next={next} />
          </div>

          <div className="my-5 flex items-center gap-3" aria-hidden>
            <span className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted">or sign up with an email</span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
              <div>
                <Label htmlFor="signup-name">Full name</Label>
                <input
                  id="signup-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  disabled={submitting}
                  onChange={(e) => setFullName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <Label htmlFor="signup-username" hint="letters, numbers, underscores">
                  Username
                </Label>
                <div className="relative">
                  <input
                    id="signup-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    disabled={submitting}
                    onChange={(e) => {
                      const nextUsername = e.target.value;
                      setUsername(nextUsername);
                      setUsernameCheck(usernameReadyState(nextUsername));
                    }}
                    placeholder="@your_name"
                    aria-invalid={usernameCheck.state === "unavailable"}
                    className={`${inputClass} pr-10`}
                  />
                  {usernameCheck.state === "available" && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-resolved">
                      <CheckIcon className="size-5" />
                    </span>
                  )}
                </div>
                {usernameCheck.message && (
                  <p
                    role="status"
                    className={`mt-1.5 text-sm ${
                      usernameCheck.state === "available" ? "text-resolved" : "text-primary"
                    }`}
                  >
                    {usernameCheck.message}
                  </p>
                )}
              </div>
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
                <p className="mt-1.5 text-xs text-muted">
                  No real inbox needed — use any address, like you@gmail.com.
                </p>
              </div>
              <div>
                <Label htmlFor="signup-password" hint={`at least ${MIN_PASSWORD} characters`}>
                  Password
                </Label>
                <PasswordInput
                  id="signup-password"
                  required
                  minLength={MIN_PASSWORD}
                  autoComplete="new-password"
                  value={password}
                  disabled={submitting}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <Label htmlFor="signup-confirm-password">Re-enter password</Label>
                <PasswordInput
                  id="signup-confirm-password"
                  required
                  minLength={MIN_PASSWORD}
                  autoComplete="new-password"
                  value={confirmPassword}
                  disabled={submitting}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                />
              </div>

              <FieldError>{error}</FieldError>

              <Button
                type="submit"
                disabled={submitting || usernameCheck.state !== "available"}
                className="w-full"
              >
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

        <p className="mt-6 text-sm text-muted">
          Already have an account?{" "}
          <Link
            href={authHref("/login", next)}
            className="font-medium text-primary hover:underline"
          >
            Log in
          </Link>
        </p>
      </Card>
    </div>
  );
}
