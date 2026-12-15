import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { csrfTokenMatches, isSameOrigin } from "./auth/csrf";
import { getSession, type SessionContext } from "./auth/session";
import { errorResponse, errors, newCorrelationId } from "./http";
import { log } from "./log";

type Access =
  /** No session needed (sign-in, setup, health). Mutations still require same origin. */
  | "public"
  /** Any signed-in session, owner or demo. */
  | "session"
  /** Owner only: demo sessions are refused with 403. */
  | "owner";

export type RouteContext<P> = {
  request: NextRequest;
  correlationId: string;
  params: P;
};

export type AuthedContext<P> = RouteContext<P> & { session: SessionContext };

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

type Handler<C> = (ctx: C) => Promise<NextResponse | Response>;

/**
 * Wraps a route handler with correlation IDs, session resolution, ownership-aware access
 * control, CSRF protection for mutations and the canonical error shape.
 */
export function route<P = Record<string, never>>(
  access: "public",
  handler: Handler<RouteContext<P>>,
): (request: NextRequest, context: { params: Promise<P> }) => Promise<Response>;
export function route<P = Record<string, never>>(
  access: "session" | "owner",
  handler: Handler<AuthedContext<P>>,
): (request: NextRequest, context: { params: Promise<P> }) => Promise<Response>;
export function route<P>(
  access: Access,
  handler: Handler<RouteContext<P>> | Handler<AuthedContext<P>>,
) {
  return async (request: NextRequest, context: { params: Promise<P> }): Promise<Response> => {
    const correlationId = newCorrelationId();
    const started = Date.now();
    let status = 500;
    try {
      const params = (await context?.params) ?? ({} as P);
      const mutating = MUTATING.has(request.method);
      if (mutating && !isSameOrigin(request.headers, request.url)) {
        throw errors.forbidden("Cross-origin request refused.");
      }

      let response: Response;
      if (access === "public") {
        response = await (handler as Handler<RouteContext<P>>)({
          request,
          correlationId,
          params,
        });
      } else {
        const session = await getSession();
        if (!session) throw errors.unauthenticated();
        if (mutating && !csrfTokenMatches(session.csrfToken, request.headers.get("x-csrf-token"))) {
          throw errors.forbidden("Missing or invalid CSRF token. Reload the page and try again.");
        }
        if (access === "owner" && session.isDemo) {
          throw errors.forbidden("This action is not available in the synthetic demo.");
        }
        response = await (handler as Handler<AuthedContext<P>>)({
          request,
          correlationId,
          params,
          session,
        });
      }
      response.headers.set("x-correlation-id", correlationId);
      response.headers.set("cache-control", "no-store");
      status = response.status;
      return response;
    } catch (error) {
      const response = errorResponse(error, correlationId);
      response.headers.set("cache-control", "no-store");
      status = response.status;
      return response;
    } finally {
      log.info("request", {
        correlationId,
        method: request.method,
        route: new URL(request.url).pathname.replace(/[0-9a-f-]{36}/gi, ":id"),
        status,
        durationMs: Date.now() - started,
      });
    }
  };
}
