import { networkInterfaces } from "node:os";

import type { NextConfig } from "next";

/**
 * Where the Spring Boot API actually lives, as seen from the Next.js server.
 * Always a real host — this is a server-to-server hop.
 */
const BACKEND = internalLoopbackUrl(
  process.env.INTERNAL_API_URL,
  "http://127.0.0.1:8080",
);
const ML_SERVICE = internalLoopbackUrl(
  process.env.INTERNAL_ML_URL,
  "http://127.0.0.1:8000",
);

function internalLoopbackUrl(value: string | undefined, fallback: string) {
  return (value ?? fallback).replace("://localhost:", "://127.0.0.1:");
}

/**
 * Every LAN address this machine currently answers on.
 *
 * `next dev` blocks cross-origin requests to its own dev-only resources, and
 * "cross-origin" means any host other than the one the server was started with
 * — so opening the app at http://192.168.x.x:3000 gets the HTML but has
 * /_next/webpack-hmr blocked, which leaves the page **server-rendered and never
 * hydrated**. It looks subtly wrong rather than broken: static markup with no
 * client components, so nothing that mounts on the client ever appears.
 *
 * Read from the interfaces rather than hard-coded, because the address changes
 * with the network — a literal list goes stale the first time you move to a
 * different Wi-Fi or tether to a phone.
 */
function lanOrigins(): string[] {
  const found = new Set<string>();
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === "IPv4" && !address.internal) {
        found.add(address.address);
      }
    }
  }
  // Explicit override for anything this can't see, e.g. a tunnel hostname.
  for (const extra of (process.env.DEV_ORIGINS ?? "").split(",")) {
    if (extra.trim()) found.add(extra.trim());
  }
  return [...found];
}

const nextConfig: NextConfig = {
  // Development only — `next start` ignores this, as there are no dev
  // resources to guard in a production build.
  allowedDevOrigins: lanOrigins(),

  /**
   * Proxy the API and uploaded photos through this origin.
   *
   * Without this, the browser would have to call http://localhost:8080
   * directly — which breaks the moment you open the app on a phone, because
   * "localhost" then means the phone. Serving everything from one origin also
   * removes the need for CORS entirely.
   */
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${BACKEND}/api/:path*` },
      { source: "/uploads/:path*", destination: `${BACKEND}/uploads/:path*` },
      {
        source: "/ml/:path*",
        destination: `${ML_SERVICE}/:path*`,
      },
    ];
  },
};

export default nextConfig;
