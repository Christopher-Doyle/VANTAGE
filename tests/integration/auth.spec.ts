import { expect, request as playwrightRequest, test } from "@playwright/test";
import { ownerQuery, resetOwnerDb } from "../helpers/db";
import { BASE_URL, TEST_OWNER } from "../helpers/fixtures";
import { demoClient, ownerClient } from "../helpers/session";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await resetOwnerDb();
});

test.describe("health", () => {
  test("liveness and readiness report version and build", async ({ request }) => {
    expect((await request.get("/health")).status()).toBe(200);
    const ready = await request.get("/health/ready");
    expect(ready.status()).toBe(200);
    const body = await ready.json();
    expect(body).toMatchObject({
      status: "ready",
      checks: { ownerDatabase: "ok", demoDatabase: "ok" },
    });
    expect(body.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(JSON.stringify(body)).not.toMatch(/postgres(ql)?:\/\//);
  });

  test("responses carry hardening headers and a nonce CSP", async ({ request }) => {
    const response = await request.get("/");
    const csp = response.headers()["content-security-policy"] ?? "";
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
    expect(response.headers()["referrer-policy"]).toBe("no-referrer");
    expect(response.headers()["permissions-policy"]).toContain("camera=()");
  });
});

test.describe("first-run setup and sign-in (VA-F01)", () => {
  test("validates setup input field by field", async ({ request }) => {
    const response = await request.post("/api/auth/setup", {
      data: { email: "not-an-email", password: "short", accountLabel: "" },
    });
    expect(response.status()).toBe(400);
    const { error } = await response.json();
    expect(error.code).toBe("validation_failed");
    expect(error.fields.map((f: { path: string }) => f.path).sort()).toEqual([
      "accountLabel",
      "email",
      "password",
    ]);
  });

  test("rejects unknown fields (mass assignment)", async ({ request }) => {
    const response = await request.post("/api/auth/setup", {
      data: { ...TEST_OWNER, role: "admin" },
    });
    expect(response.status()).toBe(400);
  });

  test("creates exactly one owner with an Argon2id hash and starter data", async () => {
    const { api } = await ownerClient();
    const [user] = await ownerQuery<{ email: string; password_hash: string }>(
      'SELECT email, password_hash FROM "user"',
    );
    expect(user?.email).toBe(TEST_OWNER.email);
    expect(user?.password_hash.startsWith("$argon2id$")).toBe(true);
    const categories = await ownerQuery<{ count: string }>('SELECT count(*) FROM "category"');
    expect(Number(categories[0]?.count)).toBeGreaterThan(5);
    const session = await (await api.get("/api/auth/session")).json();
    expect(session).toMatchObject({ user: { email: TEST_OWNER.email }, isDemo: false });
    await api.dispose();
  });

  test("refuses a second owner", async ({ request }) => {
    const response = await request.post("/api/auth/setup", {
      data: { ...TEST_OWNER, email: "second@vantage.test" },
    });
    expect(response.status()).toBe(409);
    expect((await response.json()).error.code).toBe("owner_exists");
  });

  test("normalises the email (NFKC, case) at sign-in", async ({ request }) => {
    const response = await request.post("/api/auth/sign-in", {
      data: { email: "  ＯＷＮＥＲ@VANTAGE.test ", password: TEST_OWNER.password },
    });
    expect(response.status()).toBe(200);
    expect(response.headers()["set-cookie"]).toMatch(
      /vantage_session=.*HttpOnly.*SameSite=strict/i,
    );
  });

  test("returns one generic error for unknown email and wrong password", async ({ request }) => {
    const wrongPassword = await request.post("/api/auth/sign-in", {
      data: { email: TEST_OWNER.email, password: "definitely not it" },
    });
    const unknownEmail = await request.post("/api/auth/sign-in", {
      data: { email: "nobody@vantage.test", password: "definitely not it" },
    });
    expect(wrongPassword.status()).toBe(401);
    expect(unknownEmail.status()).toBe(401);
    expect((await wrongPassword.json()).error.message).toBe(
      (await unknownEmail.json()).error.message,
    );
  });

  test("rejects absurdly long credentials before hashing", async ({ request }) => {
    const response = await request.post("/api/auth/sign-in", {
      data: { email: `${"a".repeat(5000)}@x.test`, password: "x".repeat(5000) },
    });
    expect(response.status()).toBe(400);
  });

  test("rate-limits repeated failures with Retry-After and ignores X-Forwarded-For", async () => {
    const api = await playwrightRequest.newContext({
      baseURL: BASE_URL,
      extraHTTPHeaders: { origin: BASE_URL },
    });
    const statuses: number[] = [];
    for (let i = 0; i < 7; i += 1) {
      const response = await api.post("/api/auth/sign-in", {
        headers: { "x-forwarded-for": `203.0.113.${i}` },
        data: { email: "throttled@vantage.test", password: "wrong password!" },
      });
      statuses.push(response.status());
      if (response.status() === 429) {
        expect(Number(response.headers()["retry-after"])).toBeGreaterThan(0);
      }
    }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses.slice(5)).toEqual([429, 429]);
    await api.dispose();
  });

  test("parallel guesses cannot slip past the limit", async () => {
    const api = await playwrightRequest.newContext({
      baseURL: BASE_URL,
      extraHTTPHeaders: { origin: BASE_URL },
    });
    const responses = await Promise.all(
      Array.from({ length: 12 }, () =>
        api.post("/api/auth/sign-in", {
          data: { email: "parallel@vantage.test", password: "wrong password!" },
        }),
      ),
    );
    const statuses = responses.map((r) => r.status());
    expect(statuses.filter((s) => s === 401).length).toBeLessThanOrEqual(5);
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThanOrEqual(7);
    await api.dispose();
  });
});

test.describe("host checks (DNS rebinding)", () => {
  test("requests for an unknown host name are refused", async ({ request }) => {
    for (const path of ["/health", "/api/auth/session", "/overview"]) {
      const response = await request.get(path, {
        headers: { host: "rebind.attacker.example:4311" },
      });
      expect(response.status(), path).toBe(421);
    }
    const setup = await request.post("/api/auth/setup", {
      headers: {
        host: "rebind.attacker.example:4311",
        origin: "http://rebind.attacker.example:4311",
      },
      data: {
        email: "x@y.test",
        password: "long enough password",
        accountLabel: "A",
        currencyCode: "ZAR",
      },
    });
    expect(setup.status()).toBe(421);
    expect((await request.get("/health", { headers: { host: "localhost:4311" } })).status()).toBe(
      200,
    );
  });
});

test.describe("session and CSRF protection", () => {
  test("API calls without a session get 401", async ({ request }) => {
    const response = await request.get("/api/auth/session");
    expect(response.status()).toBe(401);
    expect((await response.json()).error).toMatchObject({ code: "unauthenticated" });
  });

  test("mutations without the CSRF token are refused", async () => {
    const { api } = await ownerClient();
    const response = await api.post("/api/auth/sign-out");
    expect(response.status()).toBe(403);
    await api.dispose();
  });

  test("cross-origin mutations are refused even with a valid token", async () => {
    const { api, csrf } = await ownerClient();
    const response = await api.post("/api/auth/sign-out", {
      headers: { origin: "http://evil.test", "x-csrf-token": csrf },
    });
    expect(response.status()).toBe(403);
    await api.dispose();
  });

  test("sign-out with a valid token ends the session", async () => {
    const { api, csrf } = await ownerClient();
    expect(
      (await api.post("/api/auth/sign-out", { headers: { "x-csrf-token": csrf } })).status(),
    ).toBe(204);
    expect((await api.get("/api/auth/session")).status()).toBe(401);
    await api.dispose();
  });

  test("rejects non-JSON and oversized bodies", async ({ request }) => {
    const wrongType = await request.post("/api/auth/sign-in", {
      headers: { "content-type": "text/plain" },
      data: "email=x",
    });
    expect(wrongType.status()).toBe(415);
    const huge = await request.post("/api/auth/sign-in", {
      headers: { "content-type": "application/json" },
      data: JSON.stringify({ email: "a@b.test", password: "x".repeat(20_000) }),
    });
    expect(huge.status()).toBe(413);
  });
});

test.describe("demo session (VA-N02)", () => {
  test("is issued from the separate demo database and labelled as demo", async () => {
    const { api } = await demoClient();
    const session = await (await api.get("/api/auth/session")).json();
    expect(session.isDemo).toBe(true);
    expect(session.user.email).toBe("demo@vantage.invalid");
    const owners = await ownerQuery(
      'SELECT 1 FROM "session" s JOIN "user" u ON u.id = s.user_id WHERE u.email = $1',
      ["demo@vantage.invalid"],
    );
    expect(owners).toHaveLength(0);
    await api.dispose();
  });

  test("a link to the demo never signs the owner out without asking", async () => {
    const { api } = await ownerClient();
    const link = await api.get("/demo", { maxRedirects: 0 });
    expect(link.status()).toBe(303);
    expect(link.headers().location).toBe("/switch-to-demo");
    expect((await (await api.get("/api/auth/session")).json()).isDemo).toBe(false);

    const crossSite = await api.post("/demo", {
      headers: { origin: "http://evil.test" },
      maxRedirects: 0,
    });
    expect(crossSite.status()).toBe(403);
    expect((await (await api.get("/api/auth/session")).json()).isDemo).toBe(false);

    const sessionsBefore = await ownerQuery(`SELECT 1 FROM "session"`);
    const confirmed = await api.post("/demo", { maxRedirects: 0 });
    expect(confirmed.status()).toBe(303);
    expect(confirmed.headers().location).toBe("/overview");
    expect((await (await api.get("/api/auth/session")).json()).isDemo).toBe(true);
    // The owner session was ended on the server, not just forgotten by the browser.
    expect(await ownerQuery(`SELECT 1 FROM "session"`)).toHaveLength(sessionsBefore.length - 1);
    await api.dispose();
  });
});
