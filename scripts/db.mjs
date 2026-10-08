/**
 * Shared database connection for the ops scripts (demo-data, load-wards,
 * create-admin-account).
 *
 * Resolution order:
 *   1. DEMO_DATABASE_URL / DATABASE_URL — a full libpq connection string.
 *   2. DB_URL + DB_USERNAME + DB_PASSWORD — the Spring form from backend/.env
 *      (jdbc:postgresql://…); the jdbc: prefix is stripped and the credentials
 *      folded into the URL. This is what lets the same script run against the
 *      hosted database (Supabase) with the values already in backend/.env.
 *   3. Nothing set — the local docker-compose container (spotix-db, ugis/ugis).
 *
 * backend/.env is loaded automatically (without overriding real env vars), so
 * no secret ever has to appear on the command line.
 *
 * psql itself runs on the host when available, otherwise inside the db
 * container (which always ships the client) — so a host psql install is never
 * required, even to reach a remote database.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ENV_FILE = join(HERE, "..", "backend", ".env");
const MAX_BUFFER = 64 * 1024 * 1024;

loadDotEnv();

const DB_CONTAINER = process.env.UGIS_DB_CONTAINER ?? "spotix-db";
const CONNECTION_URL = resolveConnectionUrl();
const HAS_HOST_PSQL = CONNECTION_URL ? hostHasPsql() : false;

function loadDotEnv() {
  let text;
  try {
    text = readFileSync(ENV_FILE, "utf8");
  } catch {
    return;
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const eq = line.indexOf("=");
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim().replace(/^"(.*)"$/, "$1");
    if (!(key in process.env)) process.env[key] = value;
  }
}

function resolveConnectionUrl() {
  const explicit = process.env.DEMO_DATABASE_URL ?? process.env.DATABASE_URL;
  if (explicit) return explicit.trim();

  const jdbc = process.env.DB_URL;
  const user = process.env.DB_USERNAME;
  const password = process.env.DB_PASSWORD;
  if (!jdbc || !user || !password) return "";

  const bare = jdbc.replace(/^jdbc:/, "");
  const marker = "://";
  const at = bare.indexOf(marker);
  if (at === -1) return "";
  const creds = `${encodeURIComponent(user)}:${encodeURIComponent(password)}@`;
  return bare.slice(0, at + marker.length) + creds + bare.slice(at + marker.length);
}

function hostHasPsql() {
  try {
    execFileSync("psql", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/** A short, credential-free description of where writes are going. */
export function describeTarget() {
  if (!CONNECTION_URL) return `local container ${DB_CONTAINER} (ugis/ugis)`;
  const redacted = CONNECTION_URL.replace(/\/\/[^@]*@/, "//***@");
  return `${redacted} via ${HAS_HOST_PSQL ? "host psql" : `psql in ${DB_CONTAINER}`}`;
}

/**
 * Runs psql against the resolved target.
 *
 * @param {string} sql            piped to psql on stdin
 * @param {string[]} extraArgs    extra psql flags (e.g. ["-tAF", ","])
 * @param {object} [opts]
 * @param {"capture"|"inherit"} [opts.output="capture"]
 */
export function runPsql(sql, extraArgs = [], opts = {}) {
  const flags = ["-v", "ON_ERROR_STOP=1", ...extraArgs];
  const execOpts =
    opts.output === "inherit"
      ? { input: sql, stdio: ["pipe", "inherit", "inherit"] }
      : { input: sql, encoding: "utf8", maxBuffer: MAX_BUFFER };

  if (CONNECTION_URL) {
    return HAS_HOST_PSQL
      ? execFileSync("psql", [CONNECTION_URL, ...flags], execOpts)
      : execFileSync(
          "docker",
          ["exec", "-i", DB_CONTAINER, "psql", CONNECTION_URL, ...flags],
          execOpts,
        );
  }
  return execFileSync(
    "docker",
    ["exec", "-i", DB_CONTAINER, "psql", "-U", "ugis", "-d", "ugis", ...flags],
    execOpts,
  );
}

/** Run SQL, return combined stdout. */
export function psql(sql) {
  return runPsql(sql);
}

/** Run SQL tuple-only, unaligned, comma-separated — for reading rows back. */
export function psqlValues(sql) {
  return runPsql(sql, ["-tAF", ","]);
}
