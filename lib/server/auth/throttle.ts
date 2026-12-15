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

/** Returns seconds to wait if any key is locked, else 0. */
export async function checkThrottle(db: Db, keys: string[]): Promise<number> {
  const rows = await db.loginThrottle.findMany({ where: { key: { in: keys } } });
  const now = Date.now();
  let wait = 0;
  for (const row of rows) {
    if (row.lockedUntil && row.lockedUntil.getTime() > now) {
      wait = Math.max(wait, Math.ceil((row.lockedUntil.getTime() - now) / 1000));
    }
  }
  return wait;
}

export async function recordFailure(db: Db, keys: string[], globalKey: string): Promise<void> {
  const now = new Date();
  for (const key of keys) {
    const existing = await db.loginThrottle.findUnique({ where: { key } });
    const stale = existing && now.getTime() - existing.lastFailedAt.getTime() > RESET_AFTER_MS;
    const failures = (stale || !existing ? 0 : existing.failures) + 1;
    // The global key tolerates more failures before locking (shared across emails).
    const effective = key === globalKey ? Math.max(0, failures - 20) : failures;
    const lock = lockSecondsFor(effective);
    await db.loginThrottle.upsert({
      where: { key },
      create: {
        key,
        failures,
        lastFailedAt: now,
        lockedUntil: lock ? new Date(now.getTime() + lock * 1000) : null,
      },
      update: {
        failures,
        lastFailedAt: now,
        lockedUntil: lock ? new Date(now.getTime() + lock * 1000) : null,
      },
    });
  }
}

export async function clearFailures(db: Db, key: string): Promise<void> {
  await db.loginThrottle.deleteMany({ where: { key } });
}
