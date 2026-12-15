import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { lockSecondsFor, throttleKeys } = await import("@/lib/server/auth/throttle");

describe("login rate limiting with backoff (VA-F01)", () => {
  it("allows a few attempts, then backs off exponentially up to 15 minutes", () => {
    expect([0, 4].map(lockSecondsFor)).toEqual([0, 0]);
    expect([5, 6, 7, 8].map(lockSecondsFor)).toEqual([30, 60, 120, 240]);
    expect(lockSecondsFor(50)).toBe(900);
  });

  it("keys on hashed identities and never on client IP headers", () => {
    const keys = throttleKeys("owner@example.test");
    expect(keys).toHaveLength(2);
    expect(keys.every((k) => /^[0-9a-f]{64}$/.test(k))).toBe(true);
    expect(keys.join()).not.toContain("owner@example.test");
  });
});
