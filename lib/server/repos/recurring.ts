import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { fromIsoDate, isIsoDate, toIsoDate } from "@/lib/domain/dates";
import { audit } from "../audit";
import type { Db } from "../db";
import { errors } from "../http";
import { requireAccount } from "./accounts";

type Client = Db | Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Scheduled items per account. A forecast with more is a budget, not a projection. */
export const MAX_RECURRING_ITEMS = 50;

export type RecurringDto = {
  id: string;
  accountId: string;
  label: string;
  amountMinor: bigint;
  cadence: "weekly" | "monthly";
  startsOn: string;
  endsOn: string | null;
  categoryId: string | null;
};

const select = {
  id: true,
  accountId: true,
  label: true,
  amountMinor: true,
  cadence: true,
  startsOn: true,
  endsOn: true,
  categoryId: true,
} as const;

function toDto(item: {
  id: string;
  accountId: string;
  label: string;
  amountMinor: bigint;
  cadence: "weekly" | "monthly";
  startsOn: Date;
  endsOn: Date | null;
  categoryId: string | null;
}): RecurringDto {
  return {
    ...item,
    startsOn: toIsoDate(item.startsOn),
    endsOn: item.endsOn ? toIsoDate(item.endsOn) : null,
  };
}

export async function listRecurring(
  db: Client,
  userId: string,
  accountId: string,
): Promise<RecurringDto[]> {
  await requireAccount(db, userId, accountId);
  const items = await db.recurringItem.findMany({
    where: { userId, accountId, enabled: true },
    orderBy: [{ startsOn: "asc" }, { label: "asc" }, { id: "asc" }],
    select,
  });
  return items.map(toDto);
}

const isoDate = z.string().refine(isIsoDate, "Use a date such as 2026-12-25");

export const createRecurringSchema = z
  .object({
    accountId: z.uuid(),
    label: z.string().trim().min(1, "Give the item a name").max(80, "Use 80 characters or fewer"),
    amountMinor: z
      .string()
      .regex(/^-?\d{1,15}$/, "Use a whole number of cents, negative for money out")
      .transform((value) => BigInt(value))
      .refine((value) => value !== 0n, "Enter an amount other than zero"),
    cadence: z.enum(["weekly", "monthly"]),
    startsOn: isoDate,
    endsOn: isoDate.nullable().default(null),
    categoryId: z.uuid().nullable().default(null),
  })
  .strict()
  .refine((value) => !value.endsOn || value.endsOn >= value.startsOn, {
    path: ["endsOn"],
    message: "The last date must not be before the first",
  });

export type CreateRecurringBody = z.output<typeof createRecurringSchema>;

export async function createRecurring(args: {
  db: Db;
  userId: string;
  body: CreateRecurringBody;
  correlationId: string;
}): Promise<RecurringDto> {
  const { db, userId, body, correlationId } = args;
  await requireAccount(db, userId, body.accountId);
  if (body.categoryId) {
    const category = await db.category.findFirst({
      where: { id: body.categoryId, userId },
      select: { id: true },
    });
    if (!category) {
      throw errors.unprocessable("unknown_category", "Choose a category from your list.", [
        { path: "categoryId", message: "Choose a category from your list" },
      ]);
    }
  }
  return db.$transaction(async (tx) => {
    // Serialise creates per user so the limit cannot be passed by parallel requests.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(724004, hashtext(${userId}))`;
    const count = await tx.recurringItem.count({
      where: { userId, accountId: body.accountId, enabled: true },
    });
    if (count >= MAX_RECURRING_ITEMS) {
      throw errors.unprocessable(
        "recurring_limit",
        `An account can have up to ${MAX_RECURRING_ITEMS} recurring items.`,
      );
    }
    const item = await tx.recurringItem.create({
      data: {
        userId,
        accountId: body.accountId,
        label: body.label,
        amountMinor: body.amountMinor,
        cadence: body.cadence,
        startsOn: fromIsoDate(body.startsOn),
        endsOn: body.endsOn ? fromIsoDate(body.endsOn) : null,
        categoryId: body.categoryId,
      },
      select,
    });
    await audit(tx, {
      userId,
      action: "recurring.created",
      resourceType: "recurring_item",
      resourceId: item.id,
      correlationId,
    });
    return toDto(item);
  });
}

export async function deleteRecurring(args: {
  db: Db;
  userId: string;
  id: string;
  correlationId: string;
}): Promise<void> {
  const { db, userId, id, correlationId } = args;
  if (!UUID.test(id)) throw errors.notFound();
  await db.$transaction(async (tx) => {
    const result = await tx.recurringItem.deleteMany({ where: { id, userId } });
    if (result.count === 0) throw errors.notFound();
    await audit(tx, {
      userId,
      action: "recurring.deleted",
      resourceType: "recurring_item",
      resourceId: id,
      correlationId,
    });
  });
}
