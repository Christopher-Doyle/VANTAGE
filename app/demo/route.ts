import { NextResponse, type NextRequest } from "next/server";
import { isSameOrigin } from "@/lib/server/auth/csrf";
import {
  endSession,
  getSession,
  purgeExpiredSessions,
  startSession,
} from "@/lib/server/auth/session";
import { getDb, isDemoAvailable } from "@/lib/server/db";
import { DEMO_EMAIL } from "@/lib/server/db-identity";
import { log } from "@/lib/server/log";
import { wantsSecureCookies } from "@/lib/server/origin";

export const dynamic = "force-dynamic";

// Relative Location keeps the browser on the host it used (127.0.0.1 vs localhost).
const seeOther = (location: string) =>
  new NextResponse(null, { status: 303, headers: { Location: location } });

/**
 * Starts a synthetic demo session. The session row and every record it can reach live
 * in the separate demo database; no owner credentials or data are involved (VA-N02).
 */
async function openDemo(request: NextRequest): Promise<NextResponse> {
  if (!isDemoAvailable()) return seeOther("/?demo=unavailable");
  const db = getDb("demo");
  const user = await db.user.findUnique({ where: { email: DEMO_EMAIL } });
  if (!user) {
    log.warn("demo.not_seeded");
    return seeOther("/?demo=not-seeded");
  }
  await purgeExpiredSessions(db);
  await startSession("demo", user.id, wantsSecureCookies(request.nextUrl.protocol));
  return seeOther("/overview");
}

/**
 * A plain link opens the demo. If the owner is signed in, a link (possibly from another
 * site) must not sign them out, so they are asked first.
 */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (session && !session.isDemo) return seeOther("/switch-to-demo");
  return openDemo(request);
}

/** The owner confirmed: end the owner session, then open the demo. Same-origin only. */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request.headers, request.url)) {
    return NextResponse.json(
      { error: { code: "forbidden", message: "Cross-site request refused." } },
      { status: 403 },
    );
  }
  const session = await getSession();
  if (session && !session.isDemo) await endSession(session);
  return openDemo(request);
}
