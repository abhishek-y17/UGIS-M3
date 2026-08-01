import { lanUrl } from "@/lib/network";
import { CopyValue } from "./CopyValue";

/**
 * Development-only panel giving the address to open this app on a phone.
 *
 * Renders nothing in production. Because the API is proxied through this
 * origin, the LAN URL is genuinely all a phone needs — no separate backend
 * address, no CORS setup.
 */
export function OpenOnPhone() {
  if (process.env.NODE_ENV === "production") return null;

  const url = lanUrl(Number(process.env.PORT ?? 3000));
  if (!url) return null;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-3 rounded-2xl border border-dashed border-border bg-surface-muted/50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium">Open on your phone</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            Same Wi-Fi required. The camera and GPS only work properly on a real
            device.
          </p>
        </div>
        <CopyValue value={url} />
      </div>
    </div>
  );
}
