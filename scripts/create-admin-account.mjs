/**
 * One-time admin account seed for local/dev use (Phase 7 — see
 * docs/AuthDesign.md).
 *
 * Creates a Supabase Auth user (email+password, pre-confirmed so no email
 * flow is needed) via Supabase's Admin API, using SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY read from the environment — never hardcoded,
 * never printed. Then links it directly to a local `users` row with
 * role='ADMIN', so the account can reach /api/admin/** immediately rather
 * than waiting on AccountService's normal first-login provisioning (which
 * would create it as a plain USER).
 *
 * The password is generated locally and appears nowhere but
 * backend/admin-credentials.txt (gitignored, never committed) and this
 * script's own stdout confirmation that a file was written — never the
 * password itself.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/create-admin-account.mjs
 *
 * (Or export both first — see backend/.env, which already has real values
 * for this project.)
 *
 * Not idempotent against Supabase: if an account with this email already
 * exists there, the Admin API rejects the create and this script stops
 * rather than guessing at Supabase's list/search API shape. Delete the
 * existing "admin@ugis.local" user in the Supabase dashboard first, or set
 * ADMIN_EMAIL to a different address, then re-run.
 */
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Importing this loads backend/.env into process.env and resolves the DB
// target (local container by default, or DB_URL/DATABASE_URL for a hosted DB).
import { describeTarget, runPsql } from "./db.mjs";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@ugis.local";
const ADMIN_NAME = "Admin";
const ADMIN_USERNAME = process.env.ADMIN_USERNAME ?? "spotix_admin";

const HERE = dirname(fileURLToPath(import.meta.url));
const CREDENTIALS_FILE = join(HERE, "..", "backend", "admin-credentials.txt");

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error(
    "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment first (see backend/.env)."
  );
  process.exit(1);
}

const password = randomBytes(24).toString("base64url");

const authHeaders = {
  "Content-Type": "application/json",
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
};

async function createSupabaseUser() {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      email: ADMIN_EMAIL,
      password,
      email_confirm: true,
      user_metadata: { full_name: ADMIN_NAME, username: ADMIN_USERNAME },
    }),
  });

  const body = await res.json();
  if (res.ok) return body; // { id, email, ... }

  // Already registered (a previous run, or a manual create): adopt that user
  // and reset its password to the one generated now, so this stays a
  // one-command "get me a working admin login" — and still links the DB row,
  // which a fresh database won't have yet.
  if (res.status === 422 && body?.error_code === "email_exists") {
    console.log(`${ADMIN_EMAIL} already exists in Supabase Auth — adopting it and resetting the password.`);
    const existing = await findSupabaseUserByEmail(ADMIN_EMAIL);
    const upd = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${existing.id}`, {
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({
        password,
        email_confirm: true,
        user_metadata: { full_name: ADMIN_NAME, username: ADMIN_USERNAME },
      }),
    });
    const updBody = await upd.json();
    if (!upd.ok) {
      throw new Error(`Password reset for existing admin failed (${upd.status}): ${JSON.stringify(updBody)}`);
    }
    return updBody;
  }

  throw new Error(
    `Supabase admin user creation failed (${res.status}): ${JSON.stringify(body)}`
  );
}

async function findSupabaseUserByEmail(email) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?per_page=200`, {
    headers: authHeaders,
  });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(`Listing Supabase users failed (${res.status}): ${JSON.stringify(body)}`);
  }
  const match = (body.users ?? []).find((u) => u.email === email);
  if (!match) throw new Error(`No Supabase Auth user found for ${email}`);
  return match;
}

/** Links the Supabase user to an ADMIN-role row in the app's Postgres (see scripts/db.mjs for the target). */
function linkLocalAdminAccount(supabaseUid, email) {
  const safeEmail = email.replace(/'/g, "''");
  const safeName = ADMIN_NAME.replace(/'/g, "''");
  const safeUsername = ADMIN_USERNAME.replace(/^@/, "").replace(/'/g, "''");
  const safeUsernameNormalized = safeUsername.toLowerCase();
  const sql = `
INSERT INTO users (supabase_uid, email, name, username, username_normalized, role)
VALUES ('${supabaseUid}', '${safeEmail}', '${safeName}', '${safeUsername}', '${safeUsernameNormalized}', 'ADMIN')
ON CONFLICT (supabase_uid) DO UPDATE
SET email = EXCLUDED.email,
    name = EXCLUDED.name,
    username = EXCLUDED.username,
    username_normalized = EXCLUDED.username_normalized,
    role = 'ADMIN';
`;
  runPsql(sql, [], { output: "inherit" });
}

async function main() {
  console.log(`Creating Supabase admin user ${ADMIN_EMAIL} ...`);
  const user = await createSupabaseUser();

  console.log(`Linking ADMIN-role account → ${describeTarget()} ...`);
  linkLocalAdminAccount(user.id, user.email);

  const contents = `UGIS-M3 admin account (Phase 7 seed)
Generated: ${new Date().toISOString()}

Email:    ${ADMIN_EMAIL}
Username: @${ADMIN_USERNAME.replace(/^@/, "")}
Password: ${password}

Log in via the frontend's login page with these credentials to reach admin
routes (role=ADMIN). This file is gitignored — never commit it, never paste
its contents anywhere shared.
`;
  await writeFile(CREDENTIALS_FILE, contents, { encoding: "utf8" });

  console.log(`Done. Credentials written to ${CREDENTIALS_FILE} (gitignored, not printed here).`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
