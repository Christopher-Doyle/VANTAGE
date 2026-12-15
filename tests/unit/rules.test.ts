import { describe, expect, it } from "vitest";
import {
  categorise,
  firstMatchingRule,
  matcherSchema,
  matcherToJson,
  matches,
  type Rule,
} from "@/lib/domain/rules";

function rule(
  id: string,
  priority: number,
  matcher: Record<string, unknown>,
  categoryId = `cat-${id}`,
  enabled = true,
): Rule {
  return { id, priority, enabled, categoryId, matcher: matcherSchema.parse(matcher) };
}

const target = (cleanedDescription: string, amountMinor: bigint) => ({
  cleanedDescription,
  amountMinor,
});

describe("categorisation rules (VA-F09)", () => {
  it("cleans the match value the same way descriptions are cleaned", () => {
    const parsed = matcherSchema.parse({
      field: "description",
      operator: "contains",
      value: "  baobab-grocer ",
    });
    expect(parsed.value).toBe("BAOBAB GROCER");
    expect(parsed.direction).toBe("any");
  });

  it("supports contains, starts_with and equals", () => {
    const text = "CARD PURCHASE BAOBAB GROCER 4471";
    const m = (operator: string, value: string) =>
      matcherSchema.parse({ field: "description", operator, value });
    expect(matches(m("contains", "baobab"), target(text, -100n))).toBe(true);
    expect(matches(m("starts_with", "card purchase"), target(text, -100n))).toBe(true);
    expect(matches(m("starts_with", "baobab"), target(text, -100n))).toBe(false);
    expect(matches(m("equals", text), target(text, -100n))).toBe(true);
    expect(matches(m("equals", "card purchase"), target(text, -100n))).toBe(false);
  });

  it("filters by direction and amount bounds on the magnitude", () => {
    const m = matcherSchema.parse({
      field: "description",
      operator: "contains",
      value: "skylink",
      direction: "debit",
      minAbsMinor: "10000",
      maxAbsMinor: "50000",
    });
    expect(matches(m, target("SKYLINK DATA", -29_900n))).toBe(true);
    expect(matches(m, target("SKYLINK DATA", 29_900n))).toBe(false);
    expect(matches(m, target("SKYLINK DATA", -9_999n))).toBe(false);
    expect(matches(m, target("SKYLINK DATA", -50_001n))).toBe(false);
  });

  it("rejects unknown keys, empty values and inverted bounds", () => {
    const base = { field: "description", operator: "contains", value: "x" };
    expect(matcherSchema.safeParse({ ...base, regex: ".*" }).success).toBe(false);
    expect(matcherSchema.safeParse({ ...base, value: " -- " }).success).toBe(false);
    expect(matcherSchema.safeParse({ ...base, operator: "regex" }).success).toBe(false);
    expect(
      matcherSchema.safeParse({ ...base, minAbsMinor: "500", maxAbsMinor: "100" }).success,
    ).toBe(false);
    expect(matcherSchema.safeParse({ ...base, minAbsMinor: "-5" }).success).toBe(false);
  });

  it("applies the lowest priority number first, regardless of input order", () => {
    const rules = [
      rule("b", 20, { field: "description", operator: "contains", value: "grocer" }),
      rule("a", 10, { field: "description", operator: "contains", value: "baobab" }),
    ];
    expect(firstMatchingRule(rules, target("BAOBAB GROCER", -100n))?.id).toBe("a");
    expect(firstMatchingRule(rules.reverse(), target("BAOBAB GROCER", -100n))?.id).toBe("a");
  });

  it("skips disabled rules", () => {
    const rules = [
      rule("a", 10, { field: "description", operator: "contains", value: "baobab" }, "x", false),
      rule("b", 20, { field: "description", operator: "contains", value: "grocer" }),
    ];
    expect(firstMatchingRule(rules, target("BAOBAB GROCER", -100n))?.id).toBe("b");
  });

  it("never overrides a manual correction or a split transaction", () => {
    const rules = [rule("a", 10, { field: "description", operator: "contains", value: "rent" })];
    const base = { ...target("WILLOWBROOK RENT", -1_150_000n), splitCount: 1 };
    expect(categorise(rules, { ...base, categorisedBy: "manual" })).toEqual({
      outcome: "unchanged",
      reason: "manual",
    });
    expect(categorise(rules, { ...base, categorisedBy: "none", splitCount: 2 })).toEqual({
      outcome: "unchanged",
      reason: "split",
    });
    expect(categorise(rules, { ...base, categorisedBy: "rule" })).toEqual({
      outcome: "categorised",
      ruleId: "a",
      categoryId: "cat-a",
    });
    expect(
      categorise(rules, { ...base, cleanedDescription: "OTHER", categorisedBy: "none" }),
    ).toEqual({ outcome: "unchanged", reason: "no_match" });
  });

  it("round-trips through JSON storage", () => {
    const parsed = matcherSchema.parse({
      field: "description",
      operator: "equals",
      value: "rent",
      minAbsMinor: "100",
    });
    expect(matcherSchema.parse(matcherToJson(parsed))).toEqual(parsed);
  });

  it("matches a hostile, very long description in linear time", () => {
    const m = matcherSchema.parse({ field: "description", operator: "contains", value: "a a a b" });
    const long = "A ".repeat(50_000);
    const started = performance.now();
    expect(matches(m, target(long, -1n))).toBe(false);
    expect(performance.now() - started).toBeLessThan(200);
  });
});
