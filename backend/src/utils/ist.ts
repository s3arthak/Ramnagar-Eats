/** Helpers for working in Asia/Kolkata (IST) for daily quota resets. */

export function istDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function nextMidnightIstIso(date: Date = new Date()): string {
  const parts = istDateString(date).split("-").map(Number);
  // Next midnight IST = next day 00:00 IST = previous day 18:30 UTC.
  const next = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + 1, 18, 30, 0, 0));
  return next.toISOString();
}