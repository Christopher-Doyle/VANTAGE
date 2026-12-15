/**
 * Browser-side API client. Adds the CSRF token to every mutating request, parses the
 * canonical error shape and keeps bigint-safe money as strings (never Number).
 */
export type ApiFieldError = { path: string; message: string };

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly correlationId: string | undefined,
    readonly fields: ApiFieldError[] = [],
    readonly retryAfter?: number,
  ) {
    super(message);
  }

  fieldError(path: string): string | undefined {
    return this.fields.find((f) => f.path === path)?.message;
  }
}

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  return document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? null;
}

let tokenOverride: string | null = null;

/** Used right after sign-in, before the page has re-rendered with the new meta tag. */
export function setCsrfToken(token: string) {
  tokenOverride = token;
}

export async function api<T>(
  path: string,
  init: {
    method?: string;
    body?: unknown;
    /** Multipart upload; the browser sets the boundary header itself. */
    form?: FormData;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  } = {},
): Promise<{ data: T; headers: Headers }> {
  const method = init.method ?? "GET";
  const headers: Record<string, string> = { accept: "application/json", ...(init.headers ?? {}) };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (method !== "GET") {
    const token = tokenOverride ?? csrfToken();
    if (token) headers["x-csrf-token"] = token;
  }
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: init.form ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
      credentials: "same-origin",
      signal: init.signal,
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiRequestError(
      0,
      "network_error",
      "Could not reach the app. Check that it is running.",
      undefined,
    );
  }
  if (response.status === 204) return { data: undefined as T, headers: response.headers };
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const error = (
      body as {
        error?: {
          code?: string;
          message?: string;
          correlationId?: string;
          fields?: ApiFieldError[];
        };
      } | null
    )?.error;
    throw new ApiRequestError(
      response.status,
      error?.code ?? "http_error",
      error?.message ?? `Request failed with status ${response.status}.`,
      error?.correlationId ?? response.headers.get("x-correlation-id") ?? undefined,
      error?.fields ?? [],
      Number(response.headers.get("retry-after")) || undefined,
    );
  }
  return { data: body as T, headers: response.headers };
}
