/**
 * Copies the `browser-image-compression` UMD build into `public/vendor/`.
 *
 * With `useWebWorker: true` the library spins up a Web Worker that
 * `importScripts()` a copy of itself. Its default points at a jsdelivr CDN URL,
 * which this app must not depend on at runtime (it runs on a LAN, from phones,
 * sometimes offline — same reason the MapLibre worker is self-hosted). We pass
 * `libURL: "/vendor/browser-image-compression.js"` instead, so the worker loads
 * the copy this script places here.
 *
 * Runs before `dev` and `build` so the copy always matches the installed
 * version. The file is gitignored and regenerated from node_modules.
 */
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkgDir = join(root, "node_modules", "browser-image-compression");
const to = join(root, "public", "vendor");

const version = JSON.parse(
  await readFile(join(pkgDir, "package.json"), "utf8"),
).version;

await mkdir(to, { recursive: true });
await copyFile(
  join(pkgDir, "dist", "browser-image-compression.js"),
  join(to, "browser-image-compression.js"),
);

console.log(`browser-image-compression ${version} -> public/vendor/`);
