const DEFAULT_NEXT = "/profile";

export function safeNextPath(value: string | null | undefined, fallback = DEFAULT_NEXT) {
  if (!value) return fallback;

  try {
    const parsed = new URL(value, "http://ugis-m3.local");
    if (parsed.origin !== "http://ugis-m3.local") return fallback;
    if (!parsed.pathname.startsWith("/")) return fallback;
    if (parsed.pathname.startsWith("//")) return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export function authHref(path: "/login" | "/signup", next: string) {
  return `${path}?next=${encodeURIComponent(safeNextPath(next))}`;
}
