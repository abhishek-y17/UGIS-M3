import type { NextConfig } from "next";

/**
 * Where the Spring Boot API actually lives, as seen from the Next.js server.
 * Always a real host — this is a server-to-server hop.
 */
const BACKEND = process.env.INTERNAL_API_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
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
    ];
  },
};

export default nextConfig;
