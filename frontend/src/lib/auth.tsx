"use client";

/**
 * App-wide auth state (Phase 7 — see docs/AuthDesign.md).
 *
 * Wraps the Supabase session (who the browser is signed in as) together with
 * the backend's own account record (role, display name). `profile` is refetched
 * whenever the session changes, and is `null` while logged out or still loading.
 *
 * Resilience: the profile fetch can fail three ways — 401 (token not yet
 * verifiable, benign), or a backend/network/JWKS failure (real). Neither must
 * ever leave the app stuck: `loading` is always cleared, non-401 failures are
 * reported via `error` instead of thrown, so screens can show a retry rather
 * than an infinite skeleton or a crash.
 */
import type { Session, User } from "@supabase/supabase-js";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { ApiError, getProfile, type Profile } from "./api";
import { supabase } from "./supabase";

type AuthState = {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  /** True until the very first session check resolves. */
  loading: boolean;
  /** True when the profile fetch failed for a non-auth reason (backend down, JWKS/network). */
  error: boolean;
};

const AuthContext = createContext<AuthState>({
  session: null,
  user: null,
  profile: null,
  loading: true,
  error: false,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    session: null,
    user: null,
    profile: null,
    loading: true,
    error: false,
  });

  useEffect(() => {
    let cancelled = false;

    async function applySession(session: Session | null) {
      if (!session) {
        if (!cancelled) {
          setState({ session: null, user: null, profile: null, loading: false, error: false });
        }
        return;
      }

      // Creates the account on first call if it doesn't exist (see
      // AccountService), doubling as the post-login sync round trip.
      let profile: Profile | null = null;
      let error = false;
      try {
        profile = await getProfile();
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          // Stale/invalid token between sign-out and the auth-state event, or
          // the backend can't verify the token yet — benign, not surfaced.
          profile = null;
        } else {
          // Backend unreachable, 5xx, or JWKS/network failure — surface it so
          // the UI can offer a retry instead of hanging on the skeleton.
          error = true;
        }
      }

      if (!cancelled) {
        setState({ session, user: session.user, profile, loading: false, error });
      }
    }

    supabase.auth.getSession().then(({ data }) => applySession(data.session));

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      applySession(session);
    });

    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
