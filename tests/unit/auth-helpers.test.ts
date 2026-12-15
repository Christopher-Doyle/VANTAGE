import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  normaliseEmail,
  normalisePassword,
  setupSchema,
  signInSchema,
  hashPassword,
  verifyPassword,
} = await import("@/lib/server/auth/credentials");
const { safeNextPath } = await import("@/lib/server/auth/redirect");
const { csrfTokenMatches, isSameOrigin } = await import("@/lib/server/auth/csrf");

describe("credential normalisation (VA-F01)", () => {
  it("NFKC-normalises and lower-cases emails", () => {
    expect(normaliseEmail("  ＯＷＮＥＲ@Example.TEST ")).toBe("owner@example.test");
  });

  it("rejects absurdly long input before normalising or hashing it", () => {
    const huge = "a".repeat(10_000);
    expect(normaliseEmail(huge)).toBe("");
    expect(normalisePassword(huge)).toBe("");
    expect(
      setupSchema.safeParse({ email: "a@b.test", password: huge, accountLabel: "x" }).success,
    ).toBe(false);
  });

  it("enforces password length and email format at setup", () => {
    const ok = setupSchema.safeParse({
      email: "owner@example.test",
      password: "correct horse battery",
      accountLabel: "Everyday",
    });
    expect(ok.success).toBe(true);
    expect(
      setupSchema.safeParse({ email: "nope", password: "short", accountLabel: "x" }).success,
    ).toBe(false);
  });

  it("rejects unknown fields (mass assignment)", () => {
    const parsed = signInSchema.safeParse({ email: "a@b.test", password: "x", isAdmin: true });
    expect(parsed.success).toBe(false);
  });

  it("hashes with Argon2id and verifies only the right password", async () => {
    const stored = await hashPassword("correct horse battery");
    expect(stored.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(stored, "correct horse battery")).toBe(true);
    expect(await verifyPassword(stored, "wrong horse battery")).toBe(false);
    expect(await verifyPassword("not-a-hash", "x")).toBe(false);
  });
});

describe("safe post-sign-in redirects (open redirect)", () => {
  it.each([
    ["/transactions?month=2026-11", "/transactions?month=2026-11"],
    ["/budgets", "/budgets"],
    ["https://evil.test/overview", "/overview"],
    ["//evil.test/overview", "/overview"],
    ["/\\evil.test", "/overview"],
    ["%2F%2Fevil.test", "/overview"],
    ["/api/account", "/overview"],
    ["/overview\u0000", "/overview"],
    [null, "/overview"],
  ])("%s → %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});

describe("CSRF defences", () => {
  const url = "http://127.0.0.1:4310/api/import/commit";

  it("accepts only same-origin requests", () => {
    expect(isSameOrigin(new Headers({ origin: "http://127.0.0.1:4310" }), url)).toBe(true);
    expect(isSameOrigin(new Headers({ origin: "http://evil.test" }), url)).toBe(false);
    expect(isSameOrigin(new Headers({ origin: "null" }), url)).toBe(false);
    expect(isSameOrigin(new Headers({ "sec-fetch-site": "same-origin" }), url)).toBe(true);
    expect(isSameOrigin(new Headers({ "sec-fetch-site": "cross-site" }), url)).toBe(false);
    expect(isSameOrigin(new Headers(), url)).toBe(false);
    // The Host header the browser used wins over a normalised request URL.
    expect(
      isSameOrigin(new Headers({ origin: "http://localhost:4310", host: "localhost:4310" }), url),
    ).toBe(true);
    expect(
      isSameOrigin(new Headers({ origin: "http://evil.test", host: "localhost:4310" }), url),
    ).toBe(false);
  });

  it("compares tokens exactly", () => {
    expect(csrfTokenMatches("abc123", "abc123")).toBe(true);
    expect(csrfTokenMatches("abc123", "abc124")).toBe(false);
    expect(csrfTokenMatches("abc123", null)).toBe(false);
    expect(csrfTokenMatches("abc123", "abc1234")).toBe(false);
  });
});
