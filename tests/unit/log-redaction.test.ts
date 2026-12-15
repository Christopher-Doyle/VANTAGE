import { describe, expect, it } from "vitest";
import { redact } from "@/lib/server/log";

describe("log redaction", () => {
  it("drops sensitive values and financial records", () => {
    const out = redact({
      correlationId: "abc",
      password: "hunter2",
      sessionToken: "t0k3n",
      description: "Groceries at FreshCo",
      amountMinor: 1234n,
      email: "owner@example.test",
      nested: { csrf: "x", route: "/api/import/commit" },
    }) as Record<string, unknown>;
    expect(out.correlationId).toBe("abc");
    expect(JSON.stringify(out)).not.toMatch(/hunter2|t0k3n|FreshCo|owner@example|1234/);
    expect((out.nested as Record<string, unknown>).route).toBe("/api/import/commit");
  });

  it("never logs whole arrays (for example parsed rows)", () => {
    expect(redact({ rows: [{ a: 1 }, { a: 2 }] })).toEqual({ rows: "[array(2)]" });
  });
});
