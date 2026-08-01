"use client";

import { useEffect, useRef, useState } from "react";


import { CameraIcon, TrashIcon } from "./icons";
import { cx } from "./ui";

const MAX_BYTES = 15 * 1024 * 1024; // matches spring.servlet.multipart.max-file-size

/**
 * Camera capture / file picker with a local preview.
 *
 * `capture="environment"` asks a phone to open the rear camera directly
 * (roadmap 1.4.3). Desktop browsers ignore it and show a file dialog, which is
 * the desired fallback.
 */
export function PhotoPicker({
  onChange,
  disabled,
}: {
  onChange: (file: File | null) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /**
   * Object URLs are created and revoked from event handlers rather than an
   * effect, so the previous blob is released the moment it's replaced and no
   * state is set synchronously during render.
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
    // Reset the input so re-picking the same file still fires onChange.
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div>
      <input
        ref={inputRef}
        id="photo"
        type="file"
        accept="image/*"
        capture="environment"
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
            className="max-h-72 w-full bg-surface-muted object-contain"
          />
          <button
            type="button"
            onClick={clear}
            disabled={disabled}
            className="absolute right-2.5 top-2.5 flex items-center gap-1.5 rounded-lg bg-background/85 px-2.5 py-1.5 text-xs font-medium backdrop-blur transition-colors hover:bg-background disabled:opacity-50"
          >
            <TrashIcon className="size-3.5" />
            Remove
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled}
          className={cx(
            "flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-border",
            "px-6 py-10 text-center transition-all duration-200",
            "hover:border-primary/50 hover:bg-primary-soft/50 disabled:opacity-50",
          )}
        >
          <span className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <CameraIcon />
          </span>
          <span className="text-sm font-medium">Take or choose a photo</span>
          <span className="text-xs text-muted">
            Optional, but it helps enormously
          </span>
        </button>
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm text-primary">
          {error}
        </p>
      )}
    </div>
  );
}
