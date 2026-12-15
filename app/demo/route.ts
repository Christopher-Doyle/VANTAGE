import { NextResponse, type NextRequest } from "next/server";
import { startSession } from "@/lib/server/auth/session";
import { getDb, isDemoAvailable } from "@/lib/server/db";
import { log } from "@/lib/server/log";

export const dynamic = "force-dynamic";

/**
 * Starts a synthetic demo session. The session row and every record it can reach live
 * in the separate demo database; no owner credentials or data are involved (VA-N02).
 */
export async function GET(request: NextRequest) {
  if (!isDemoAvailable()) {
    return new NextResponse(null, { status: 303, headers: { Location: "/?demo=unavailable" } });
  }
  const user = await getDb("demo").user.findFirst({ orderBy: { createdAt: "asc" } });
  if (!user) {
    log.warn("demo.not_seeded");
    return new NextResponse(null, { status: 303, headers: { Location: "/?demo=not-seeded" } });
  }
  await startSession("demo", user.id, request.nextUrl.protocol === "https:");
  // Relative Location keeps the browser on the host it used (127.0.0.1 vs localhost).
  return new NextResponse(null, { status: 303, headers: { Location: "/overview" } });
}
