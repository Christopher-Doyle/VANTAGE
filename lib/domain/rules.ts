/**
 * Categorisation rules (VA-F09). Rules are evaluated in ascending priority and the first
 * enabled match wins. A manual correction always outranks automation, so rules never
 * touch a transaction the owner categorised by hand.
 *
 * Matching is plain substring/prefix/equality on the cleaned description. There are no
 * user-supplied regular expressions, so a rule cannot trigger catastrophic backtracking.
 */
import { z } from "zod";
import { cleanDescription } from "./fingerprint";
import { absMinor, type Minor } from "./money";

export const MATCH_OPERATORS = ["contains", "starts_with", "equals"] as const;
export type MatchOperator = (typeof MATCH_OPERATORS)[number];

export const MAX_RULE_VALUE_LENGTH = 120;
export const MAX_RULES = 200;

const minorString = z
  .string()
  .regex(/^\d{1,15}$/, "Use a whole number of cents")
  .transform((value) => BigInt(value));

export const matcherSchema = z
  .object({
    field: z.literal("description"),
    operator: z.enum(MATCH_OPERATORS),
    value: z
      .string()
      .max(MAX_RULE_VALUE_LENGTH * 4)
      .transform(cleanDescription)
      .pipe(z.string().min(1, "Enter text to match").max(MAX_RULE_VALUE_LENGTH)),
    direction: z.enum(["any", "debit", "credit"]).default("any"),
    minAbsMinor: minorString.optional(),
    maxAbsMinor: minorString.optional(),
  })
  .strict()
  .refine(
    (m) =>
      m.minAbsMinor === undefined || m.maxAbsMinor === undefined || m.minAbsMinor <= m.maxAbsMinor,
    { message: "Minimum must not exceed maximum", path: ["maxAbsMinor"] },
  );

export type Matcher = z.output<typeof matcherSchema>;

/** Serialises a parsed matcher for JSON storage (bigints as decimal strings). */
export function matcherToJson(matcher: Matcher): Record<string, string> {
  const out: Record<string, string> = {
    field: matcher.field,
    operator: matcher.operator,
    value: matcher.value,
    direction: matcher.direction,
  };
  if (matcher.minAbsMinor !== undefined) out.minAbsMinor = matcher.minAbsMinor.toString();
  if (matcher.maxAbsMinor !== undefined) out.maxAbsMinor = matcher.maxAbsMinor.toString();
  return out;
}

export type Rule = {
  id: string;
  priority: number;
  enabled: boolean;
  categoryId: string;
  matcher: Matcher;
};

export type RuleTarget = {
  cleanedDescription: string;
  amountMinor: Minor;
};

export function matches(matcher: Matcher, target: RuleTarget): boolean {
  const amount = target.amountMinor;
  if (matcher.direction === "debit" && amount >= 0n) return false;
  if (matcher.direction === "credit" && amount <= 0n) return false;
  const magnitude = absMinor(amount);
  if (matcher.minAbsMinor !== undefined && magnitude < matcher.minAbsMinor) return false;
  if (matcher.maxAbsMinor !== undefined && magnitude > matcher.maxAbsMinor) return false;

  const text = target.cleanedDescription;
  switch (matcher.operator) {
    case "contains":
      return text.includes(matcher.value);
    case "starts_with":
      return text.startsWith(matcher.value);
    case "equals":
      return text === matcher.value;
  }
}

/** Rules in evaluation order: ascending priority, ties broken by id for determinism. */
export function orderRules(rules: readonly Rule[]): Rule[] {
  return [...rules].sort((a, b) =>
    a.priority !== b.priority ? a.priority - b.priority : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
}

/** Returns the first enabled rule that matches, or null. */
export function firstMatchingRule(rules: readonly Rule[], target: RuleTarget): Rule | null {
  for (const rule of orderRules(rules)) {
    if (rule.enabled && matches(rule.matcher, target)) return rule;
  }
  return null;
}

export type CategorisationState = "none" | "rule" | "manual";

export type Categorisation =
  | { outcome: "unchanged"; reason: "manual" | "no_match" | "split" }
  | { outcome: "categorised"; ruleId: string; categoryId: string };

/**
 * Decides how a transaction should be categorised. Manual corrections are never
 * overwritten, and multi-split transactions are left alone because a single rule
 * cannot describe how to divide them.
 */
export function categorise(
  rules: readonly Rule[],
  target: RuleTarget & { categorisedBy: CategorisationState; splitCount: number },
): Categorisation {
  if (target.categorisedBy === "manual") return { outcome: "unchanged", reason: "manual" };
  if (target.splitCount > 1) return { outcome: "unchanged", reason: "split" };
  const rule = firstMatchingRule(rules, target);
  if (!rule) return { outcome: "unchanged", reason: "no_match" };
  return { outcome: "categorised", ruleId: rule.id, categoryId: rule.categoryId };
}
