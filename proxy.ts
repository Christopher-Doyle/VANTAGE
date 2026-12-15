import { NextResponse, type NextRequest } from "next/server";
import { isAllowedHost, wantsSecureCookies } from "@/lib/server/origin";

/**
 * Security headers for every response, with a fresh CSP nonce per request.
 *
 * `style-src-attr 'unsafe-inline'` permits inline style *attributes* only (used by the
 * chart and dialog libraries for positioning); `<style>` elements and all scripts still
 * require the nonce.
 */
export function proxy(request: NextRequest) {
  // Refuse unknown Host names first (DNS rebinding); see lib/server/origin.ts.
  if (!isAllowedHost(request.headers.get("host"))) {
    return new NextResponse("Unknown host. Open Vantage at the address it was set up on.\n", {
      status: 421,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const https = wantsSecureCookies(request.nextUrl.protocol);

  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Development injects unhashed <style> tags for hot reloading; production uses the nonce.
    isDev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("x-pathname", request.nextUrl.pathname);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  response.headers.set("Cross-Origin-Resource-Policy", "same-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), browsing-topics=()",
  );
  if (https) {
    response.headers.set("Strict-Transport-Security", "max-age=31536000");
  }
  return response;
}

export const config = {
  matcher: [
    // Skip static assets; everything else (pages and API) gets the headers.
    { source: "/((?!_next/static|_next/image|favicon.ico).*)" },
  ],
};
