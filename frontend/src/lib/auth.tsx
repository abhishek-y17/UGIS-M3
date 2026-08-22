"use client";

/**
 * App-wide auth state (Phase 7 — see docs/AuthDesign.md).
 *
 * Wraps the Supabase session (who the browser is signed in as) together with
 * the backend's own account record (role, display name) — the two matter for
 * different things: the session is what `api.ts` attaches to every request,
 * the profile is what decides whether an admin link or action shows up.
 * `profile` is refetched whenever the session changes, and is `null` while
 * logged out or still loading — never a stale value from a previous account.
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
};

const AuthContext = createContext<AuthState>({
  session: null,
  user: null,
  profile: null,
  loading: true,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    session: null,
    user: null,
    profile: null,
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;

    async function applySession(session: Session | null) {
      if (!session) {
        if (!cancelled) setState({ session: null, user: null, profile: null, loading: false });
        return;
      }
      // The account is created on this very call if it doesn't exist yet —
      // see AccountService on the backend — so this also doubles as the
      // "sync after login" round trip the frontend needs anyway.
      const profile = await getProfile().catch((err) => {
        // A stale/invalid token between sign-out and the auth-state event
        // firing; not worth surfacing, the next event corrects it.
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      });
      if (!cancelled) {
        setState({ session, user: session.user, profile, loading: false });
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
