import { timingSafeEqual } from "node:crypto";

/**
 * Same-origin check for state-changing requests. The Origin header (or, failing that,
 * Sec-Fetch-Site) must show the request came from this app's own pages.
 */
export function isSameOrigin(headers: Headers, requestUrl: string): boolean {
  const origin = headers.get("origin");
  const expected = new URL(requestUrl);
  // Compare with the Host the browser actually addressed; frameworks may normalise request.url.
  const expectedHost = headers.get("host") ?? expected.host;
  if (origin) {
    if (origin === "null") return false;
    try {
      const parsed = new URL(origin);
      if (parsed.protocol === expected.protocol && parsed.host === expectedHost) return true;
      // Behind a TLS-terminating proxy the browser origin is the configured public one.
      return Boolean(process.env.PUBLIC_ORIGIN) && parsed.origin === publicOriginValue();
    } catch {
      return false;
    }
  }
  return headers.get("sec-fetch-site") === "same-origin";
}

function publicOriginValue(): string | null {
  try {
    return new URL(process.env.PUBLIC_ORIGIN ?? "").origin;
  } catch {
    return null;
  }
}

/** Constant-time comparison of the per-session CSRF token. */
export function csrfTokenMatches(expected: string, provided: string | null): boolean {
  if (!provided) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
