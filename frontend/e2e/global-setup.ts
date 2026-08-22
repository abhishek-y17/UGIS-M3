/**
 * Ensures a dedicated, zero-privilege Supabase test account exists before
 * the suite runs (Phase 7 — reporting and cleanup actions are authenticated
 * now, see docs/AuthDesign.md). Every spec that needs to be logged in drives
 * the real `/login` form with these credentials via `loginAsTestUser` in
 * report-flow.spec.ts — this file only guarantees that login will succeed.
 *
 * The password isn't a secret worth protecting: this account can create
 * throwaway test reports and nothing else, and every row it ever creates is
 * cleaned up by the tests themselves. Idempotent — if the account already
 * exists (every run after the first), its password is reset to the known
 * value rather than erroring, since the Admin API's create call doesn't
 * return an existing account's password to compare against.
 */
export const E2E_TEST_EMAIL = "e2e-tester@ugis.local";
export const E2E_TEST_PASSWORD = "E2E-Tester-Only-Not-A-Real-Secret-9f2a";

export default async function globalSetup() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set to run the e2e suite " +
        "(see backend/.env) — reporting and cleanup flows are authenticated now.",
    );
  }

  const adminHeaders = {
    "Content-Type": "application/json",
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
  };

  const create = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({
      email: E2E_TEST_EMAIL,
      password: E2E_TEST_PASSWORD,
      email_confirm: true,
    }),
  });
  if (create.ok) return;

  // Already exists — find it and reset its password to the known value.
  const list = await fetch(`${supabaseUrl}/auth/v1/admin/users?per_page=200`, {
    headers: adminHeaders,
  });
  const listBody = await list.json();
  const users = (listBody.users ?? listBody) as Array<{ id: string; email: string }>;
  const existing = users.find((u) => u.email === E2E_TEST_EMAIL);
  if (!existing) {
    throw new Error(`Could not create or find the e2e test Supabase user (${E2E_TEST_EMAIL}).`);
  }

  const reset = await fetch(`${supabaseUrl}/auth/v1/admin/users/${existing.id}`, {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ password: E2E_TEST_PASSWORD }),
  });
  if (!reset.ok) {
    throw new Error(`Could not reset the e2e test Supabase user's password: ${await reset.text()}`);
  }
}
