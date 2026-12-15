import { request as playwrightRequest, type APIRequestContext } from "@playwright/test";
import { BASE_URL, TEST_OWNER } from "./fixtures";

export type Client = { api: APIRequestContext; csrf: string };

/** Signs in as the test owner, creating the profile on first use. */
export async function ownerClient(): Promise<Client> {
  const api = await playwrightRequest.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { origin: BASE_URL },
  });
  let response = await api.post("/api/auth/setup", { data: TEST_OWNER });
  if (response.status() === 409) {
    response = await api.post("/api/auth/sign-in", {
      data: { email: TEST_OWNER.email, password: TEST_OWNER.password },
    });
  }
  if (!response.ok())
    throw new Error(`owner sign-in failed: ${response.status()} ${await response.text()}`);
  const { csrfToken } = (await response.json()) as { csrfToken: string };
  return { api, csrf: csrfToken };
}

/** Starts a synthetic demo session through the public /demo entry. */
export async function demoClient(): Promise<Client> {
  const api = await playwrightRequest.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { origin: BASE_URL },
  });
  const entry = await api.get("/demo", { maxRedirects: 0 });
  if (entry.status() !== 303) throw new Error(`demo entry failed: ${entry.status()}`);
  const session = await api.get("/api/auth/session");
  const { csrfToken } = (await session.json()) as { csrfToken: string };
  return { api, csrf: csrfToken };
}
