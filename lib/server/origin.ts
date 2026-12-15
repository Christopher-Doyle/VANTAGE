/**
 * Which host names this app answers to, and whether its cookies must be Secure.
 *
 * Only loopback names, APP_HOST and the host of PUBLIC_ORIGIN are accepted. A request
 * for any other Host is refused before it reaches a page or the API, which stops DNS
 * rebinding: a hostile site that points its own name at 127.0.0.1 still sends its own
 * name as Host. Kept free of server-only imports so the proxy and tests can use it.
 */

const LOOPBACK = ["127.0.0.1", "localhost", "[::1]"];

type Env = Record<string, string | undefined>;

/** The host name of a Host header value, lower-cased, without the port. */
export function hostnameOf(host: string): string {
  const value = host.trim().toLowerCase();
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    return end === -1 ? value : value.slice(0, end + 1);
  }
  const colon = value.indexOf(":");
  return colon === -1 ? value : value.slice(0, colon);
}

function publicOrigin(env: Env): URL | null {
  if (!env.PUBLIC_ORIGIN) return null;
  try {
    return new URL(env.PUBLIC_ORIGIN);
  } catch {
    return null;
  }
}

export function allowedHostnames(env: Env = process.env): Set<string> {
  const names = new Set(LOOPBACK);
  const appHost = env.APP_HOST?.trim();
  if (appHost && appHost !== "0.0.0.0" && appHost !== "::") {
    names.add(appHost.includes(":") && !appHost.startsWith("[") ? `[${appHost}]` : appHost);
  }
  const origin = publicOrigin(env);
  if (origin) names.add(origin.hostname.toLowerCase());
  return names;
}

export function isAllowedHost(host: string | null, env: Env = process.env): boolean {
  if (!host) return false;
  return allowedHostnames(env).has(hostnameOf(host));
}

/** Cookies are Secure when the request arrived over HTTPS or PUBLIC_ORIGIN is https. */
export function wantsSecureCookies(requestProtocol: string, env: Env = process.env): boolean {
  return requestProtocol === "https:" || publicOrigin(env)?.protocol === "https:";
}
