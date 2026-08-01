/**
 * Copies MapLibre's web-worker bundle into `public/maplibre/`.
 *
 * MapLibre parses vector tiles in a module worker whose file imports a sibling
 * chunk. Turbopack does not resolve that URL, so the worker never starts, the
 * style never finishes loading, and the map renders nothing — silently, with
 * no console error and no `error` event. Self-hosting the worker and pointing
 * `setWorkerUrl` at it is the supported fix.
 *
 * Runs before `dev` and `build` so the copies always match the installed
 * version. Both files must sit in the same directory: the worker imports the
 * shared chunk relatively.
 */
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "maplibre-gl", "dist");
const to = join(root, "public", "maplibre");

const FILES = ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"];

const version = JSON.parse(
  await readFile(join(root, "node_modules", "maplibre-gl", "package.json"), "utf8"),
).version;

await mkdir(to, { recursive: true });
for (const file of FILES) {
  await copyFile(join(from, file), join(to, file));
}

console.log(`maplibre worker ${version} -> public/maplibre/`);
