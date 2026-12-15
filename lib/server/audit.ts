import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "./db";
import { log } from "./log";

type AuditInput = {
  userId: string | null;
  action: string;
  resourceType?: string;
  resourceId?: string;
  correlationId: string;
  /** Counts and identifiers only. Never descriptions, amounts, tokens or passwords. */
  metadata?: Prisma.InputJsonValue;
};

export async function audit(db: Db | Prisma.TransactionClient, input: AuditInput): Promise<void> {
  await db.auditEvent.create({
    data: {
      userId: input.userId,
      action: input.action,
      resourceType: input.resourceType ?? null,
      resourceId: input.resourceId ?? null,
      correlationId: input.correlationId,
      ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
    },
  });
  log.info("audit", {
    action: input.action,
    resourceType: input.resourceType,
    correlationId: input.correlationId,
  });
}

/**
 * Removes activity entries older than the retention period (RETENTION_DAYS, default 365)
 * and throttle records idle for longer than a day. Runs on each successful sign-in.
 */
export async function pruneOldActivity(db: Db, retentionDays: number): Promise<void> {
  const now = Date.now();
  await db.auditEvent.deleteMany({
    where: { occurredAt: { lt: new Date(now - retentionDays * 24 * 60 * 60 * 1000) } },
  });
  await db.loginThrottle.deleteMany({
    where: { lastFailedAt: { lt: new Date(now - 24 * 60 * 60 * 1000) } },
  });
}
