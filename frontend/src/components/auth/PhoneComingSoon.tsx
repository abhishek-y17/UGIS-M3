/**
 * v2 slot (deferred — needs a paid SMS provider, see docs/AuthDesign.md § 2).
 * Shown but disabled so the login/signup layout doesn't need reshaping when
 * phone + OTP actually lands.
 */
export function PhoneComingSoon() {
  return (
    <button
      type="button"
      disabled
      aria-disabled
      className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-dashed border-border px-5 py-2.5 text-[0.95rem] font-medium text-muted opacity-60"
    >
      Continue with phone
      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-normal">
        Coming soon
      </span>
    </button>
  );
}
