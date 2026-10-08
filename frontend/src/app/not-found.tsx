import { ButtonLink } from "@/components/ui-styles";

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:px-6">
      <p className="font-mono text-sm text-muted">404</p>
      <h1 className="animate-rise mt-2 text-2xl font-semibold tracking-tight">
        We couldn&rsquo;t find that
      </h1>
      <p className="animate-rise mt-2.5 leading-relaxed text-muted">
        The page or tracking code you&rsquo;re looking for doesn&rsquo;t exist.
        Double-check the code — they look like{" "}
        <span className="font-mono">BLR-7F3K2Q</span>.
      </p>
      <div className="animate-rise mt-7 flex flex-col gap-2.5 sm:flex-row">
        <ButtonLink href="/track" variant="secondary">
          Try another code
        </ButtonLink>
        <ButtonLink href="/report">Report an issue</ButtonLink>
      </div>
    </div>
  );
}
