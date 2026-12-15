import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { log } from "./log";

/** One JSON error shape for every endpoint. */
export type ErrorBody = {
  error: {
    code: string;
    message: string;
    correlationId: string;
    fields?: { path: string; message: string }[];
  };
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: { path: string; message: string }[],
    readonly headers?: Record<string, string>,
  ) {
    super(message);
  }
}

export const errors = {
  validation: (fields: { path: string; message: string }[]) =>
    new ApiError(400, "validation_failed", "Some fields are invalid.", fields),
  badRequest: (message: string) => new ApiError(400, "bad_request", message),
  unauthenticated: () => new ApiError(401, "unauthenticated", "Sign in to continue."),
  forbidden: (message = "This action is not permitted.") => new ApiError(403, "forbidden", message),
  /** Used for both missing and not-owned records so existence is never revealed. */
  notFound: () => new ApiError(404, "not_found", "Not found."),
  conflict: (code: string, message: string) => new ApiError(409, code, message),
  tooLarge: (message: string) => new ApiError(413, "payload_too_large", message),
  unprocessable: (code: string, message: string, fields?: { path: string; message: string }[]) =>
    new ApiError(422, code, message, fields),
  rateLimited: (retryAfterSeconds: number) =>
    new ApiError(429, "rate_limited", "Too many attempts. Wait and try again.", undefined, {
      "Retry-After": String(retryAfterSeconds),
    }),
  unavailable: () =>
    new ApiError(503, "unavailable", "A dependency is temporarily unavailable. Try again shortly."),
};

export function newCorrelationId(): string {
  return randomUUID();
}

export function zodFields(error: z.ZodError): { path: string; message: string }[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join(".") || "(body)",
    message: issue.message,
  }));
}

/** Serialises an error. Unknown errors become an opaque 500 that carries only the correlation ID. */
export function errorResponse(error: unknown, correlationId: string): NextResponse<ErrorBody> {
  if (error instanceof z.ZodError)
    return errorResponse(errors.validation(zodFields(error)), correlationId);
  if (error instanceof ApiError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          correlationId,
          ...(error.fields ? { fields: error.fields } : {}),
        },
      },
      {
        status: error.status,
        headers: { "x-correlation-id": correlationId, ...(error.headers ?? {}) },
      },
    );
  }
  // Races the explicit checks cannot rule out: two requests creating the same record, or
  // a record removed between the ownership check and the write.
  const prismaCode =
    (error as { name?: unknown; code?: unknown } | null)?.name === "PrismaClientKnownRequestError"
      ? (error as { code?: unknown }).code
      : undefined;
  if (prismaCode === "P2002") {
    return errorResponse(
      new ApiError(
        409,
        "conflict",
        "This changed at the same moment elsewhere. Reload and try again.",
      ),
      correlationId,
    );
  }
  if (prismaCode === "P2025") return errorResponse(errors.notFound(), correlationId);
  log.error("request.unhandled_error", {
    correlationId,
    errorName: error instanceof Error ? error.name : typeof error,
    // Message only, no stack with data: Prisma errors can echo parameter values.
    errorCode: (error as { code?: unknown })?.code,
  });
  return NextResponse.json(
    {
      error: {
        code: "internal_error",
        message: "Something went wrong. Quote the correlation ID if you report it.",
        correlationId,
      },
    },
    { status: 500, headers: { "x-correlation-id": correlationId } },
  );
}

/** JSON replacer: bigint money leaves the server as an exact decimal-free integer string. */
export function jsonSafe<T>(value: T): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, inner) => (typeof inner === "bigint" ? inner.toString() : inner)),
  );
}

export function json(
  body: unknown,
  init: { status?: number; headers?: Record<string, string>; correlationId: string },
): NextResponse {
  return NextResponse.json(jsonSafe(body), {
    status: init.status ?? 200,
    headers: { "x-correlation-id": init.correlationId, ...(init.headers ?? {}) },
  });
}

/** Reads a JSON body with a hard size limit, before any parsing. */
export async function readJson(request: Request, maxBytes = 1_000_000): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw errors.tooLarge(`Request body exceeds ${maxBytes} bytes.`);
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "Send the request body as application/json.");
  }
  const text = await request.text();
  if (Buffer.byteLength(text) > maxBytes)
    throw errors.tooLarge(`Request body exceeds ${maxBytes} bytes.`);
  try {
    return JSON.parse(text);
  } catch {
    throw errors.badRequest("The request body is not valid JSON.");
  }
}
