/**
 * Seeds the public demo database with the deterministic synthetic dataset.
 *
 * Safety: it only ever writes to DEMO_DATABASE_URL, refuses to run if that URL is the
 * owner database, and wipes the demo database first so a reseed is reproducible.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { fromIsoDate } from "../lib/domain/dates";
import { DEFAULT_ANCHOR, DEFAULT_SEED, generateSyntheticDataset } from "../lib/domain/synthetic";
import { DEMO_EMAIL, isSameDatabase } from "../lib/server/db-identity";

if (existsSync(".env")) process.loadEnvFile(".env");

const demoUrl = process.env.DEMO_DATABASE_URL;
const ownerUrl = process.env.DATABASE_URL;
if (!demoUrl) {
  console.error("DEMO_DATABASE_URL is not set.");
  process.exit(1);
}
if (ownerUrl && isSameDatabase(demoUrl, ownerUrl)) {
  console.error("Refusing to seed: DEMO_DATABASE_URL points at the owner database.");
  process.exit(1);
}

const seed = Number(process.env.DEMO_SEED ?? DEFAULT_SEED);
const anchor = process.env.DEMO_ANCHOR_DATE ?? DEFAULT_ANCHOR;

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: demoUrl }) });

async function main() {
  const data = generateSyntheticDataset(seed, anchor);

  // The demo user has no usable password: demo sessions are issued without sign-in.
  const unusableHash = await hash(randomBytes(32).toString("base64url"), { algorithm: 2 });

  if (data.user.email !== DEMO_EMAIL)
    throw new Error("The synthetic dataset must use the demo account.");

  await db.$transaction(
    async (tx) => {
      // Second guard, on the data itself: a demo database only ever holds the demo account.
      // Anything else means this URL reaches a real ledger, so nothing is wiped.
      const others = await tx.user.count({ where: { email: { not: DEMO_EMAIL } } });
      if (others > 0) {
        throw new Error(
          "Refusing to seed: this database holds accounts other than the demo account.",
        );
      }
      await tx.$executeRawUnsafe(
        'TRUNCATE "audit_event", "forecast_run", "recurring_item", "transaction_split", "transaction", "import_batch", "categorisation_rule", "budget", "category", "account", "session", "login_throttle", "user" CASCADE',
      );

      await tx.user.create({
        data: { id: data.user.id, email: data.user.email, passwordHash: unusableHash },
      });
      await tx.account.createMany({
        // Distinct creation times keep the everyday account first in every list.
        data: data.accounts.map((a, index) => ({
          ...a,
          userId: data.user.id,
          createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)),
        })),
      });
      await tx.category.createMany({
        data: data.categories.map((c) => ({ ...c, userId: data.user.id })),
      });
      for (const account of data.accounts) {
        const rows = data.transactions.filter((t) => t.accountId === account.id);
        const batchId = account.id === data.accounts[0]!.id ? data.batchId : crypto.randomUUID();
        await tx.importBatch.create({
          data: {
            id: batchId,
            accountId: account.id,
            filenameHash: "0".repeat(64),
            mappingJson: { source: "synthetic-seed", seed, anchor },
            status: "completed",
            idempotencyKey: `seed-${seed}-${account.id}`,
            requestHash: "0".repeat(64),
            insertedCount: rows.length,
            importedAt: fromIsoDate(anchor),
          },
        });
        await tx.transaction.createMany({
          data: rows.map((t) => ({
            id: t.id,
            accountId: t.accountId,
            batchId,
            postedAt: fromIsoDate(t.postedDate),
            amountMinor: t.amountMinor,
            description: t.description,
            cleanedDescription: t.cleanedDescription,
            fingerprint: t.fingerprint,
            categorisedBy: t.categorisedBy,
          })),
        });
        await tx.transactionSplit.createMany({
          data: rows.flatMap((t) =>
            t.splits.map((s, position) => ({ ...s, transactionId: t.id, position })),
          ),
        });
      }
      await tx.budget.createMany({
        data: data.budgets.map((b) => ({ ...b, userId: data.user.id, currencyCode: "ZAR" })),
      });
      await tx.categorisationRule.createMany({
        data: data.rules.map((r) => ({
          id: r.id,
          userId: data.user.id,
          name: r.name,
          priority: r.priority,
          matcherJson: r.matcher,
          categoryId: r.categoryId,
        })),
      });
      await tx.recurringItem.createMany({
        data: data.recurring.map((r) => ({
          ...r,
          userId: data.user.id,
          startsOn: fromIsoDate(r.startsOn),
        })),
      });
    },
    { timeout: 60_000 },
  );

  console.log(
    `Seeded demo database: ${data.transactions.length} synthetic transactions across ${data.accounts.length} accounts (seed ${seed}, anchor ${anchor}).`,
  );
}

main()
  .catch((error: unknown) => {
    console.error("Demo seed failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
