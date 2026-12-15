const ALLOWED_PREFIXES = [
  "/overview",
  "/transactions",
  "/import",
  "/budgets",
  "/forecast",
  "/settings",
];

/**
 * Validates the post-sign-in `next` target. Only same-origin app paths are accepted;
 * anything else (absolute URLs, protocol-relative `//host`, backslashes, encoded
 * tricks, control characters) falls back to the overview.
 */
export function safeNextPath(raw: string | null | undefined, fallback = "/overview"): string {
  if (!raw || raw.length > 512) return fallback;
  let value = raw;
  try {
    value = decodeURIComponent(raw);
  } catch {
    return fallback;
  }
  if (!value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f]/.test(value)) {
    return fallback;
  }
  const url = new URL(value, "http://vantage.invalid");
  if (url.origin !== "http://vantage.invalid") return fallback;
  const allowed = ALLOWED_PREFIXES.some(
    (prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`),
  );
  return allowed ? `${url.pathname}${url.search}` : fallback;
}
