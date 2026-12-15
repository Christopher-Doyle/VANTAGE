import "server-only";
import { cookies } from "next/headers";
import { getConfig } from "../config";
import { getDb, type DataStore, type Db } from "../db";
import { newToken, sha256Hex } from "./tokens";

export const OWNER_COOKIE = "vantage_session";
export const DEMO_COOKIE = "vantage_demo";

const ABSOLUTE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const IDLE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours without activity
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

export type SessionContext = {
  sessionId: string;
  userId: string;
  email: string;
  store: DataStore;
  db: Db;
  csrfToken: string;
  isDemo: boolean;
};

function cookieOptions(secure: boolean, maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

/** Creates a session in the given store and sets its cookie. Rotation: the old session is revoked. */
export async function startSession(
  store: DataStore,
  userId: string,
  secure: boolean,
): Promise<{ csrfToken: string }> {
  const jar = await cookies();
  const db = getDb(store);
  const cookieName = store === "demo" ? DEMO_COOKIE : OWNER_COOKIE;

  const previous = jar.get(cookieName)?.value;
  if (previous) {
    await db.session.deleteMany({ where: { tokenHash: sha256Hex(previous) } });
  }

  const token = newToken();
  const csrfToken = newToken(24);
  await db.session.create({
    data: {
      userId,
      tokenHash: sha256Hex(token),
      csrfToken,
      expiresAt: new Date(Date.now() + ABSOLUTE_TTL_MS),
    },
  });
  jar.set(cookieName, token, cookieOptions(secure, ABSOLUTE_TTL_MS / 1000));
  // Owner and demo identities never coexist in one browser session.
  jar.delete(store === "demo" ? OWNER_COOKIE : DEMO_COOKIE);
  return { csrfToken };
}

async function lookup(store: DataStore, token: string): Promise<SessionContext | null> {
  const db = getDb(store);
  const row = await db.session.findUnique({
    where: { tokenHash: sha256Hex(token) },
    include: { user: { select: { id: true, email: true } } },
  });
  if (!row) return null;
  const now = Date.now();
  if (row.expiresAt.getTime() <= now || row.lastSeenAt.getTime() + IDLE_TTL_MS <= now) {
    await db.session.delete({ where: { id: row.id } }).catch(() => undefined);
    return null;
  }
  if (now - row.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await db.session.update({ where: { id: row.id }, data: { lastSeenAt: new Date(now) } });
  }
  return {
    sessionId: row.id,
    userId: row.user.id,
    email: row.user.email,
    store,
    db,
    csrfToken: row.csrfToken,
    isDemo: store === "demo",
  };
}

/**
 * Resolves the caller's session. The owner cookie is only ever looked up in the owner
 * database and the demo cookie only in the demo database, so a demo session has no
 * path to owner rows (VA-N02). In public demo mode the owner cookie is ignored.
 */
export async function getSession(): Promise<SessionContext | null> {
  const jar = await cookies();
  const config = getConfig();
  const ownerToken = jar.get(OWNER_COOKIE)?.value;
  if (ownerToken && !config.DEMO_MODE && ownerToken.length <= 128) {
    const session = await lookup("owner", ownerToken);
    if (session) return session;
  }
  const demoToken = jar.get(DEMO_COOKIE)?.value;
  if (demoToken && config.DEMO_DATABASE_URL && demoToken.length <= 128) {
    return lookup("demo", demoToken);
  }
  return null;
}

export async function endSession(session: SessionContext): Promise<void> {
  await session.db.session.deleteMany({ where: { id: session.sessionId } });
  const jar = await cookies();
  jar.delete(session.isDemo ? DEMO_COOKIE : OWNER_COOKIE);
}

/** Removes expired and idle sessions; called on sign-in and on each demo entry. */
export async function purgeExpiredSessions(db: Db): Promise<void> {
  const now = Date.now();
  await db.session.deleteMany({
    where: {
      OR: [
        { expiresAt: { lt: new Date(now) } },
        { lastSeenAt: { lt: new Date(now - IDLE_TTL_MS) } },
      ],
    },
  });
}
