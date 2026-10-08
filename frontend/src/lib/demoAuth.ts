"use client";

/**
 * One-click "demo citizen" login (additive to the normal email+password flow).
 *
 * Each browser gets its own persistent demo identity: a synthetic
 * `demo_‹rand›@ugis-m3.app` account is created once via `supabase.auth.signUp`
 * and its credentials are cached in `localStorage` (`ugis_m3_demo_cred`), so the
 * next visit from the same browser signs straight back into the same citizen —
 * their reports, points, and activity persist.
 *
 * This is never an admin path: `signUp` always yields a plain `role = USER`
 * account (see `AccountService` on the backend).
 *
 * Fallbacks, in order:
 *   1. Browser blocks `localStorage` (private windows): the fresh identity still
 *      works for the page session, just not persisted across visits.
 *   2. `signUp` itself fails (e.g. the Supabase project still has "Confirm
 *      email" on, or rate-limits): fall back to a single shared demo account if
 *      `NEXT_PUBLIC_DEMO_EMAIL` / `NEXT_PUBLIC_DEMO_PASSWORD` are configured.
 */
import { supabase } from "./supabase";

const STORAGE_KEY = "ugis_m3_demo_cred";

const SHARED_DEMO_EMAIL = process.env.NEXT_PUBLIC_DEMO_EMAIL ?? "";
const SHARED_DEMO_PASSWORD = process.env.NEXT_PUBLIC_DEMO_PASSWORD ?? "";

type DemoCred = { email: string; password: string; username: string };

export type DemoLoginResult =
  | { ok: true; persisted: boolean }
  | { ok: false; error: string };

function readStoredCred(): DemoCred | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DemoCred>;
    if (
      parsed &&
      typeof parsed.email === "string" &&
      typeof parsed.password === "string"
    ) {
      return {
        email: parsed.email,
        password: parsed.password,
        username: typeof parsed.username === "string" ? parsed.username : "",
      };
    }
  } catch {
    // Private window, storage disabled, or a corrupt value — behave as if this
    // browser has no demo identity yet.
  }
  return null;
}

function writeStoredCred(cred: DemoCred): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cred));
    return true;
  } catch {
    return false;
  }
}

function randomToken(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

function generateCred(): DemoCred {
  // 12 hex chars → username "demo_xxxxxxxxxxxx" (17 chars), matches the
  // backend's ^[A-Za-z0-9_]+$ / 4-24 policy. Email local part is kept identical
  // so the backend's fallback username generator lands on the same value if the
  // metadata username is ever ignored.
  const username = `demo_${randomToken(6)}`;
  return {
    username,
    email: `${username}@ugis-m3.app`,
    // Long and mixed-case — clears any Supabase password policy.
    password: `Demo-${randomToken(16)}`,
  };
}

async function signIn(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email, password });
}

async function sharedDemoFallback(reason: string): Promise<DemoLoginResult> {
  if (!SHARED_DEMO_EMAIL || !SHARED_DEMO_PASSWORD) {
    return {
      ok: false,
      error:
        reason ||
        "Could not start a demo session. Please try again in a moment.",
    };
  }
  const { error } = await signIn(SHARED_DEMO_EMAIL, SHARED_DEMO_PASSWORD);
  return error ? { ok: false, error: error.message } : { ok: true, persisted: false };
}

/**
 * Signs the browser in as its demo citizen, creating that identity on first
 * use. The caller redirects on `{ ok: true }`; `persisted` is false when the
 * identity only lives for this page session (private window / shared fallback).
 */
export async function demoLogin(): Promise<DemoLoginResult> {
  // 1. Reuse this browser's existing demo identity.
  const stored = readStoredCred();
  if (stored) {
    const { error } = await signIn(stored.email, stored.password);
    if (!error) return { ok: true, persisted: true };
    // Stored identity no longer works (account deleted, project reset) — drop
    // it and mint a fresh one below.
  }

  // 2. Mint a fresh per-browser demo identity.
  const cred = generateCred();
  const { data, error } = await supabase.auth.signUp({
    email: cred.email,
    password: cred.password,
    options: { data: { full_name: "Demo citizen", username: cred.username } },
  });

  if (error) {
    return sharedDemoFallback(error.message);
  }

  // Some projects return a user but no session from signUp — sign in explicitly.
  if (!data.session) {
    const login = await signIn(cred.email, cred.password);
    if (login.error) {
      // Almost always "Email not confirmed" — the Supabase project still has
      // email confirmation enabled. Fall back to the shared account if set.
      return sharedDemoFallback(login.error.message);
    }
  }

  const persisted = writeStoredCred(cred);
  return { ok: true, persisted };
}
