import "server-only";
import type { Db } from "../db";
import { sha256Hex } from "./tokens";

const FREE_ATTEMPTS = 5;
const BASE_LOCK_SECONDS = 30;
const MAX_LOCK_SECONDS = 15 * 60;
const RESET_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * Exponential backoff after FREE_ATTEMPTS failures: 30 s, 60 s, 120 s … capped at 15 min.
 * Pure so it can be unit-tested.
 */
export function lockSecondsFor(failures: number): number {
  if (failures < FREE_ATTEMPTS) return 0;
  return Math.min(MAX_LOCK_SECONDS, BASE_LOCK_SECONDS * 2 ** (failures - FREE_ATTEMPTS));
}

/**
 * Throttle keys are hashes. Client IP is deliberately not used: without a trusted proxy,
 * X-Forwarded-For is attacker-controlled, so limits apply per account and globally.
 */
export function throttleKeys(email: string): string[] {
  return [sha256Hex(`email:${email}`), sha256Hex("global")];
}

/** Failures the shared global key tolerates before it starts to lock (it spans all emails). */
const GLOBAL_ALLOWANCE = 20;

/**
 * Counts this attempt before the password is checked, so parallel guesses cannot all pass
 * a check that runs before any failure is written. The keys are read and updated under one
 * transaction-scoped advisory lock. Returns seconds to wait when a key is already locked;
 * the attempt is then refused and not counted. A correct password clears the count with
 * attemptSucceeded, so the owner is never left locked out after signing in.
 */
export async function beginAttempt(db: Db, keys: string[], globalKey: string): Promise<number> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(724005)`;
    const now = new Date();
    const rows = await tx.loginThrottle.findMany({ where: { key: { in: keys } } });
    let wait = 0;
    for (const row of rows) {
      if (row.lockedUntil && row.lockedUntil > now) {
        wait = Math.max(wait, Math.ceil((row.lockedUntil.getTime() - now.getTime()) / 1000));
      }
    }
    if (wait > 0) return wait;
    for (const key of keys) {
      const existing = rows.find((row) => row.key === key);
      const stale = existing && now.getTime() - existing.lastFailedAt.getTime() > RESET_AFTER_MS;
      const failures = (stale || !existing ? 0 : existing.failures) + 1;
      const effective = key === globalKey ? Math.max(0, failures - GLOBAL_ALLOWANCE) : failures;
      const lock = lockSecondsFor(effective);
      const lockedUntil = lock ? new Date(now.getTime() + lock * 1000) : null;
      await tx.loginThrottle.upsert({
        where: { key },
        create: { key, failures, lastFailedAt: now, lockedUntil },
        update: { failures, lastFailedAt: now, lockedUntil },
      });
    }
    return 0;
  });
}

/** Clears the counts after a correct password. */
export async function attemptSucceeded(db: Db, keys: string[]): Promise<void> {
  await db.loginThrottle.deleteMany({ where: { key: { in: keys } } });
}
