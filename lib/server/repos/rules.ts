import "server-only";
import { z } from "zod";
import { categorise, matcherSchema, matcherToJson, MAX_RULES, type Rule } from "@/lib/domain/rules";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "../audit";
import type { Db } from "../db";
import { ApiError, errors } from "../http";

type Client = Db | Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RuleDto = {
  id: string;
  name: string;
  priority: number;
  enabled: boolean;
  categoryId: string;
  matcher: Record<string, string>;
};

const ruleSelect = {
  id: true,
  name: true,
  priority: true,
  enabled: true,
  categoryId: true,
  matcherJson: true,
} satisfies Prisma.CategorisationRuleSelect;

function toDto(row: Prisma.CategorisationRuleGetPayload<{ select: typeof ruleSelect }>): RuleDto {
  return {
    id: row.id,
    name: row.name,
    priority: row.priority,
    enabled: row.enabled,
    categoryId: row.categoryId,
    matcher: row.matcherJson as Record<string, string>,
  };
}

export async function listRules(db: Client, userId: string): Promise<RuleDto[]> {
  const rows = await db.categorisationRule.findMany({
    where: { userId },
    orderBy: [{ priority: "asc" }, { id: "asc" }],
    select: ruleSelect,
  });
  return rows.map(toDto);
}

/** Enabled rules with a readable matcher, ready for evaluation. */
export async function loadRules(db: Client, userId: string): Promise<Rule[]> {
  const rows = await db.categorisationRule.findMany({ where: { userId, enabled: true } });
  const rules: Rule[] = [];
  for (const r of rows) {
    const matcher = matcherSchema.safeParse(r.matcherJson);
    if (matcher.success) {
      rules.push({
        id: r.id,
        priority: r.priority,
        enabled: r.enabled,
        categoryId: r.categoryId,
        matcher: matcher.data,
      });
    }
  }
  return rules;
}

const nameSchema = z.string().trim().min(1, "Give the rule a name").max(80);

export const createRuleSchema = z
  .object({
    name: nameSchema,
    matcher: matcherSchema,
    categoryId: z.uuid(),
    enabled: z.boolean().default(true),
  })
  .strict();

export const updateRuleSchema = z
  .object({
    name: nameSchema.optional(),
    matcher: matcherSchema.optional(),
    categoryId: z.uuid().optional(),
    enabled: z.boolean().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing to change" });

export const reorderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(MAX_RULES) }).strict();

async function requireCategory(db: Client, userId: string, categoryId: string) {
  const owned = await db.category.count({ where: { id: categoryId, userId } });
  if (owned === 0) {
    throw errors.validation([{ path: "categoryId", message: "Choose one of your categories." }]);
  }
}

async function requireRule(db: Client, userId: string, id: string) {
  if (!UUID.test(id)) throw errors.notFound();
  const rule = await db.categorisationRule.findFirst({ where: { id, userId }, select: ruleSelect });
  if (!rule) throw errors.notFound();
  return rule;
}

export async function createRule(args: {
  db: Db;
  userId: string;
  body: z.output<typeof createRuleSchema>;
  correlationId: string;
}): Promise<RuleDto> {
  const { db, userId, body, correlationId } = args;
  await requireCategory(db, userId, body.categoryId);
  return db.$transaction(async (tx) => {
    // Serialise rule creation per owner so the next priority is never taken twice.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(724003, hashtext(${userId}))`;
    const count = await tx.categorisationRule.count({ where: { userId } });
    if (count >= MAX_RULES) {
      throw new ApiError(422, "rule_limit", `You can keep up to ${MAX_RULES} rules.`);
    }
    const last = await tx.categorisationRule.aggregate({
      where: { userId },
      _max: { priority: true },
    });
    const row = await tx.categorisationRule.create({
      data: {
        userId,
        name: body.name,
        priority: (last._max.priority ?? 0) + 1,
        matcherJson: matcherToJson(body.matcher),
        categoryId: body.categoryId,
        enabled: body.enabled,
      },
      select: ruleSelect,
    });
    await audit(tx, {
      userId,
      action: "rule.created",
      resourceType: "categorisation_rule",
      resourceId: row.id,
      correlationId,
    });
    return toDto(row);
  });
}

export async function updateRule(args: {
  db: Db;
  userId: string;
  id: string;
  body: z.output<typeof updateRuleSchema>;
  correlationId: string;
}): Promise<RuleDto> {
  const { db, userId, id, body, correlationId } = args;
  await requireRule(db, userId, id);
  if (body.categoryId) await requireCategory(db, userId, body.categoryId);
  return db.$transaction(async (tx) => {
    const row = await tx.categorisationRule.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.matcher !== undefined ? { matcherJson: matcherToJson(body.matcher) } : {}),
        ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
        ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
      },
      select: ruleSelect,
    });
    await audit(tx, {
      userId,
      action: "rule.updated",
      resourceType: "categorisation_rule",
      resourceId: id,
      correlationId,
      metadata: { fields: Object.keys(body) },
    });
    return toDto(row);
  });
}

export async function deleteRule(args: {
  db: Db;
  userId: string;
  id: string;
  correlationId: string;
}): Promise<void> {
  const { db, userId, id, correlationId } = args;
  await requireRule(db, userId, id);
  await db.$transaction(async (tx) => {
    // Transactions it categorised keep their category; only the link to the rule goes.
    await tx.categorisationRule.delete({ where: { id } });
    await audit(tx, {
      userId,
      action: "rule.deleted",
      resourceType: "categorisation_rule",
      resourceId: id,
      correlationId,
    });
  });
}

/** Sets the evaluation order. `ids` must list every rule the owner has, exactly once. */
export async function reorderRules(args: {
  db: Db;
  userId: string;
  ids: string[];
  correlationId: string;
}): Promise<RuleDto[]> {
  const { db, userId, ids, correlationId } = args;
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(724003, hashtext(${userId}))`;
    const existing = await tx.categorisationRule.findMany({
      where: { userId },
      select: { id: true },
    });
    const known = new Set(existing.map((r) => r.id));
    const unique = new Set(ids.map((id) => id.toLowerCase()));
    if (
      unique.size !== ids.length ||
      unique.size !== known.size ||
      [...unique].some((id) => !known.has(id))
    ) {
      throw errors.validation([
        { path: "ids", message: "List every rule exactly once. Reload and try again." },
      ]);
    }
    // Two passes keep the (user, priority) unique index and the non-negative check
    // satisfied at every step: first lift every rule above the current maximum, then
    // write the final 1..n order.
    await tx.$executeRaw`UPDATE "categorisation_rule" SET "priority" = "priority" + (SELECT max("priority") + 1 FROM "categorisation_rule" WHERE "user_id" = ${userId}::uuid) WHERE "user_id" = ${userId}::uuid`;
    for (const [index, id] of [...unique].entries()) {
      await tx.categorisationRule.update({ where: { id }, data: { priority: index + 1 } });
    }
    await audit(tx, {
      userId,
      action: "rule.reordered",
      resourceType: "categorisation_rule",
      correlationId,
      metadata: { count: ids.length },
    });
    return listRules(tx, userId);
  });
}

export type ApplyOutcome = {
  checked: number;
  changed: number;
  cleared: number;
  skippedManual: number;
};

/**
 * Re-runs the enabled rules over the owner's transactions. Manual choices and splits are
 * never touched; a transaction a rule categorised earlier goes back to uncategorised when
 * no rule matches it any more. Changed transactions get a new version, so an edit drawer
 * open on one of them will see a conflict rather than overwrite the result.
 */
export async function applyRules(args: {
  db: Db;
  userId: string;
  correlationId: string;
}): Promise<ApplyOutcome> {
  const { db, userId, correlationId } = args;
  return db.$transaction(
    async (tx) => {
      const rules = await loadRules(tx, userId);
      const rows = await tx.transaction.findMany({
        where: { account: { userId } },
        select: {
          id: true,
          amountMinor: true,
          cleanedDescription: true,
          categorisedBy: true,
          ruleId: true,
          version: true,
          splits: { select: { id: true, categoryId: true } },
        },
      });
      const outcome: ApplyOutcome = {
        checked: rows.length,
        changed: 0,
        cleared: 0,
        skippedManual: 0,
      };
      for (const row of rows) {
        const decision = categorise(rules, {
          cleanedDescription: row.cleanedDescription,
          amountMinor: row.amountMinor,
          categorisedBy: row.categorisedBy,
          splitCount: row.splits.length,
        });
        const split = row.splits[0];
        if (!split) continue;
        if (decision.outcome === "categorised") {
          if (row.ruleId === decision.ruleId && split.categoryId === decision.categoryId) continue;
          // Only if nobody changed the transaction since it was read (for example a manual
          // recategorisation saved at the same moment); otherwise that edit wins.
          const claimed = await tx.transaction.updateMany({
            where: { id: row.id, version: row.version },
            data: { categorisedBy: "rule", ruleId: decision.ruleId, version: { increment: 1 } },
          });
          if (claimed.count === 0) continue;
          await tx.transactionSplit.updateMany({
            where: { id: split.id, transactionId: row.id },
            data: { categoryId: decision.categoryId },
          });
          outcome.changed += 1;
        } else if (decision.reason === "manual") {
          outcome.skippedManual += 1;
        } else if (decision.reason === "no_match" && row.categorisedBy === "rule") {
          const claimed = await tx.transaction.updateMany({
            where: { id: row.id, version: row.version },
            data: { categorisedBy: "none", ruleId: null, version: { increment: 1 } },
          });
          if (claimed.count === 0) continue;
          await tx.transactionSplit.updateMany({
            where: { id: split.id, transactionId: row.id },
            data: { categoryId: null },
          });
          outcome.cleared += 1;
        }
      }
      await audit(tx, {
        userId,
        action: "rule.applied",
        resourceType: "categorisation_rule",
        correlationId,
        metadata: { changed: outcome.changed, cleared: outcome.cleared },
      });
      return outcome;
    },
    { timeout: 60_000 },
  );
}
