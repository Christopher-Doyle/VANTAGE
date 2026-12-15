/**
 * Whether two PostgreSQL connection URLs address the same database. Loopback spellings
 * (localhost, 127.0.0.1, ::1) count as one host and a missing port means 5432, so the
 * demo database can never be the owner database under a different spelling.
 */

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

function identity(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const name = decodeURIComponent(parsed.pathname.replace(/^\//, "")) || parsed.username;
    return `${LOOPBACK.has(host) ? "loopback" : host}:${parsed.port || "5432"}/${name}`;
  } catch {
    return null;
  }
}

export function isSameDatabase(a: string, b: string): boolean {
  const left = identity(a);
  const right = identity(b);
  // Unparseable URLs are treated as the same, so a mistake fails closed.
  return left === null || right === null || left === right;
}

/** The only account the synthetic demo seed creates. */
export const DEMO_EMAIL = "demo@vantage.invalid";
