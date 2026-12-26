/** Same-origin path helpers for post-login and notification redirects. */

export function safeInternalPath(raw: unknown, fallback = "/"): string {
  if (typeof raw !== "string" || raw.trim() === "") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return fallback;
  try {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://ramnagareats.local";
    const url = new URL(trimmed, origin);
    if (url.origin !== origin) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
