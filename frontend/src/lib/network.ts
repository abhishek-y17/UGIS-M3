import "server-only";

import { networkInterfaces } from "node:os";

/**
 * The LAN address this dev server is reachable on, e.g. http://192.168.1.5:3000
 *
 * Used to offer a "open this on your phone" link. Returns null when there's no
 * external IPv4 interface (offline, or containerised).
 */
export function lanUrl(port = 3000): string | null {
  const interfaces = networkInterfaces();

  for (const addresses of Object.values(interfaces)) {
    for (const address of addresses ?? []) {
      // `family` is 'IPv4' on modern Node, 4 on older — accept both.
      const isIPv4 = address.family === "IPv4" || (address.family as unknown) === 4;
      if (isIPv4 && !address.internal) {
        return `http://${address.address}:${port}`;
      }
    }
  }
  return null;
}
