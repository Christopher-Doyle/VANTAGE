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
  const home = new URL("/", request.url);
  if (!isDemoAvailable()) {
    home.searchParams.set("demo", "unavailable");
    return NextResponse.redirect(home, 303);
  }
  const user = await getDb("demo").user.findFirst({ orderBy: { createdAt: "asc" } });
  if (!user) {
    log.warn("demo.not_seeded");
    home.searchParams.set("demo", "not-seeded");
    return NextResponse.redirect(home, 303);
  }
  await startSession("demo", user.id, request.nextUrl.protocol === "https:");
  return NextResponse.redirect(new URL("/overview", request.url), 303);
}
