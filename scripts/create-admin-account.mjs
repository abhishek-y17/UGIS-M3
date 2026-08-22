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
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@ugis.local";
const ADMIN_NAME = "Admin";

const HERE = dirname(fileURLToPath(import.meta.url));
const CREDENTIALS_FILE = join(HERE, "..", "backend", "admin-credentials.txt");

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error(
    "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment first (see backend/.env)."
  );
  process.exit(1);
}

const password = randomBytes(24).toString("base64url");

async function createSupabaseUser() {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
    },
    body: JSON.stringify({
      email: ADMIN_EMAIL,
      password,
      email_confirm: true,
      user_metadata: { full_name: ADMIN_NAME },
    }),
  });

  const body = await res.json();
  if (!res.ok) {
    throw new Error(
      `Supabase admin user creation failed (${res.status}): ${JSON.stringify(body)}`
    );
  }
  return body; // { id, email, ... }
}

/** Links the Supabase user to a local ADMIN-role account via a direct SQL insert into the dev Postgres container. */
function linkLocalAdminAccount(supabaseUid, email) {
  const sql = `
INSERT INTO users (supabase_uid, email, name, role)
VALUES ('${supabaseUid}', '${email.replace(/'/g, "''")}', '${ADMIN_NAME}', 'ADMIN')
ON CONFLICT (supabase_uid) DO UPDATE SET role = 'ADMIN';
`;
  execFileSync("docker", ["exec", "-i", "ugis-db", "psql", "-U", "ugis", "-d", "ugis"], {
    input: sql,
    stdio: ["pipe", "inherit", "inherit"],
  });
}

async function main() {
  console.log(`Creating Supabase admin user ${ADMIN_EMAIL} ...`);
  const user = await createSupabaseUser();

  console.log("Linking local ADMIN-role account ...");
  linkLocalAdminAccount(user.id, user.email);

  const contents = `UGIS-M3 admin account (Phase 7 seed)
Generated: ${new Date().toISOString()}

Email:    ${ADMIN_EMAIL}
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
