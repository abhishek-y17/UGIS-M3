/**
 * Client-side Supabase Auth (Phase 7 — see docs/AuthDesign.md).
 *
 * The whole app talks to the backend through same-origin `/api/*` calls (see
 * `api.ts`), never server-rendered data that would need a session on the
 * Next.js server — so there is no need for `@supabase/ssr`, a proxy, or
 * cookie-based sessions here. This is the plain browser client: it keeps the
 * session in `localStorage` and refreshes tokens automatically, and every
 * `request()` call in `api.ts` reads the current access token from it.
 *
 * Empty strings rather than a thrown error when the env vars are unset,
 * matching this project's "blank stays safe until actually used" convention
 * for local config (see backend/.env.example) — the client simply fails at
 * the point of an actual auth call rather than crashing the whole app on
 * every page that happens to import this module.
 */
import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  {
    auth: {
      // Keep the logged-in browser session across refreshes. Calling
      // supabase.auth.signOut() on the profile page clears this persisted state.
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  },
);
