"use client";

import { useEffect, useRef, useState } from "react";

import { CameraIcon, GalleryIcon, TrashIcon } from "./icons";
import { cx } from "./ui";

const MAX_BYTES = 15 * 1024 * 1024; // matches spring.servlet.multipart.max-file-size

/**
 * Photo capture with two distinct paths.
 *
 * `capture="environment"` makes a phone open the rear camera directly, but it
 * also *removes the gallery option entirely* — you cannot attach a photo taken
 * a minute ago. So there are two inputs: one with `capture`, one without.
 *
 * Both are driven by `<label for>` rather than a programmatic `input.click()`.
 * A synthetic click on a hidden file input is unreliable on real iOS Safari
 * (it works in headless Chromium, which is why this passed tests while failing
 * on a phone). A label is the native, always-supported affordance.
 */
export function PhotoPicker({
  onChange,
  disabled,
}: {
  onChange: (file: File | null) => void;
  disabled?: boolean;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /**
   * Object URLs are created and revoked from event handlers rather than an
   * effect, so the previous blob is released the moment it's replaced.
   */
  function replacePreview(url: string | null) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = url;
    setPreview(url);
  }

  // Final safety net: release whatever is outstanding when unmounting.
  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
    };
  }, []);

  function handleSelect(selected: File | undefined) {
    setError(null);
    if (!selected) return;

    if (!selected.type.startsWith("image/")) {
      setError("That file isn't an image.");
      return;
    }
    if (selected.size > MAX_BYTES) {
      setError(
        `That image is ${(selected.size / 1024 / 1024).toFixed(1)} MB — the limit is 15 MB.`,
      );
      return;
    }
    replacePreview(URL.createObjectURL(selected));
    onChange(selected);
  }

  function clear() {
    replacePreview(null);
    onChange(null);
    setError(null);
    // Reset both inputs so re-picking the same file still fires onChange.
    if (cameraRef.current) cameraRef.current.value = "";
    if (galleryRef.current) galleryRef.current.value = "";
  }

  const tile =
    "flex flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl " +
    "border-2 border-dashed border-border px-4 py-7 text-center transition-all duration-200 " +
    "hover:border-primary/50 hover:bg-primary-soft/40 active:scale-[0.99] " +
    "has-[:focus-visible]:border-primary has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[var(--ring)]";

  return (
    <div>
      {/* Rear camera on a phone; a file dialog on desktop. */}
      <input
        ref={cameraRef}
        id="photo-camera"
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        disabled={disabled}
        onChange={(e) => handleSelect(e.target.files?.[0])}
      />
      {/* No `capture`, so the OS offers the photo library. */}
      <input
        ref={galleryRef}
        id="photo-gallery"
        type="file"
        accept="image/*"
        className="sr-only"
        disabled={disabled}
        onChange={(e) => handleSelect(e.target.files?.[0])}
      />

      {preview ? (
        <div className="animate-pop relative overflow-hidden rounded-2xl border border-border">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt="The photo you selected"
            className="max-h-80 w-full bg-surface-muted object-contain"
          />
          <button
            type="button"
            onClick={clear}
            disabled={disabled}
            className="absolute right-2.5 top-2.5 flex items-center gap-1.5 rounded-lg bg-background/85 px-3 py-2 text-xs font-medium backdrop-blur transition-colors hover:bg-background disabled:opacity-50"
          >
            <TrashIcon className="size-4" />
            Remove
          </button>
        </div>
      ) : (
        <div className={cx("flex gap-2.5", disabled && "pointer-events-none opacity-50")}>
          <label htmlFor="photo-camera" className={tile}>
            <span className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <CameraIcon className="size-5" />
            </span>
            <span className="text-sm font-medium">Take a photo</span>
          </label>

          <label htmlFor="photo-gallery" className={tile}>
            <span className="flex size-11 items-center justify-center rounded-xl bg-surface-muted text-muted">
              <GalleryIcon className="size-5" />
            </span>
            <span className="text-sm font-medium">Choose a photo</span>
          </label>
        </div>
      )}

      {!preview && (
        <p className="mt-2 text-center text-xs text-muted">
          Optional, but it helps enormously
        </p>
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm text-primary">
          {error}
        </p>
      )}
    </div>
  );
}
