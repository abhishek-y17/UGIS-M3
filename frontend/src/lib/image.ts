"use client";

/**
 * Client-side photo preprocessing for the report flow.
 *
 * Every photo the reporter picks is normalised to a web- and vision-friendly
 * JPEG before it's used anywhere (preview, "Fill with AI" classify call,
 * upload):
 *
 *   - HEIC/HEIF -> JPEG (`heic-to`, which wraps a current libheif-wasm — the
 *     older `heic2any` bundles a 2019 libheif that rejects modern iPhone HEICs
 *     with "ERR_LIBHEIF format not supported"). iPhones save HEIC by default;
 *     the OpenAI vision model and most browsers can't read it, so an
 *     unconverted HEIC previews blank and classifies as garbage.
 *   - Downscale the longest side to ~1280px and re-encode at JPEG q0.8. A
 *     4-12 MB gallery photo becomes a few hundred KB — smaller base64 to
 *     `/ml/classify`, smaller upload, and EXIF rotation baked into the pixels.
 *
 * The compression step runs in a Web Worker (via `browser-image-compression`)
 * so the main thread doesn't freeze. The worker loads a self-hosted copy of the
 * library (see `scripts/sync-image-compression.mjs`) rather than the library's
 * default CDN URL.
 *
 * `preprocessImage` never throws: on any failure it logs and returns the
 * original file, so a reporter is never blocked from submitting.
 */

const LONGEST_SIDE = 1280;
const QUALITY = 0.8;

/**
 * Self-hosted `browser-image-compression` UMD build for its worker's
 * `importScripts` (see `scripts/sync-image-compression.mjs`). Must be an
 * absolute URL: the worker is created from a `blob:` URL, and a root-relative
 * path would resolve against that blob origin rather than the page.
 */
const compressionLibUrl = () =>
  `${window.location.origin}/vendor/browser-image-compression.js`;

const HEIC_MIME = /^image\/(heic|heif)(-sequence)?$/i;
const HEIC_EXT = /\.(heic|heif)$/i;

/**
 * iOS often hands over an *empty* MIME type for a HEIC picked from the gallery,
 * so the file extension is a real signal, not a fallback.
 */
export function isHeic(file: File): boolean {
  return HEIC_MIME.test(file.type) || HEIC_EXT.test(file.name);
}

function toJpegName(name: string): string {
  const base = name.replace(/\.[^./\\]+$/, "").trim();
  return `${base || "photo"}.jpg`;
}

/**
 * Normalise a picked photo to a downscaled JPEG. Never rejects — returns the
 * original `file` unchanged if conversion or compression fails for any reason.
 *
 * The caller is responsible for the "is this plausibly an image" gate; this
 * function does not re-validate the MIME type.
 */
export async function preprocessImage(file: File): Promise<File> {
  // Best result so far — starts as the original, upgraded to the converted JPEG
  // once HEIC decoding succeeds, so a later compression failure still returns
  // something usable rather than the unreadable HEIC.
  let best = file;

  try {
    if (isHeic(file)) {
      // libheif-wasm decode; runs in a worker (see heic-to), so the ~seconds
      // this takes on a large photo don't freeze the page.
      const { heicTo } = await import("heic-to/next");
      const blob = await heicTo({ blob: file, type: "image/jpeg", quality: 0.9 });
      best = new File([blob], toJpegName(file.name), {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
    }

    const { default: imageCompression } = await import("browser-image-compression");
    const compressed = await imageCompression(best, {
      maxWidthOrHeight: LONGEST_SIDE,
      initialQuality: QUALITY,
      useWebWorker: true,
      fileType: "image/jpeg",
      libURL: compressionLibUrl(),
    });

    return new File([compressed], toJpegName(file.name), {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch (err) {
    console.warn("[preprocessImage] using best-effort result", err);
    return best;
  }
}
