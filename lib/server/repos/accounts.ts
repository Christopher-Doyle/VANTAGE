import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "../db";
import { errors } from "../http";

type Client = Db | Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Loads an account only if it belongs to the caller. A missing account and someone else's
 * account produce the same 404, so existence is never revealed.
 */
export async function requireAccount(db: Client, userId: string, accountId: string) {
  if (!UUID.test(accountId)) throw errors.notFound();
  const account = await db.account.findFirst({ where: { id: accountId, userId } });
  if (!account) throw errors.notFound();
  return account;
}

export async function listAccounts(db: Client, userId: string) {
  return db.account.findMany({
    where: { userId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, label: true, currencyCode: true, openingBalanceMinor: true },
  });
}
