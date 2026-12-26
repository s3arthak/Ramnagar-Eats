/** Client-side mirror of the backend/SW notification URL allowlist (Plan 15). */

const ALLOWED_PATHS = [
  /^\/$/,
  /^\/restaurants$/,
  /^\/restaurant\/[A-Za-z0-9_-]+$/,
  /^\/orders$/,
  /^\/orders\/[A-Za-z0-9_-]+$/,
  /^\/addresses$/,
  /^\/cart$/,
  /^\/checkout$/,
  /^\/delivery$/,
  /^\/delivery\/[A-Za-z0-9_-]+$/,
  /^\/profile$/,
];

export function safeNotificationUrl(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/";
  try {
    const url = new URL(trimmed, "https://ramnagareats.local");
    if (url.origin !== "https://ramnagareats.local") return "/";
    if (url.search) return "/";
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : "/";
    if (path === "/profile") {
      if (url.hash === "" || url.hash === "#notifications") return `/profile${url.hash}`;
      return "/";
    }
    if (url.hash) return "/";
    return ALLOWED_PATHS.some((pattern) => pattern.test(path)) ? path : "/";
  } catch {
    return "/";
  }
}
