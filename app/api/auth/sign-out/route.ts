import { NextResponse } from "next/server";
import { audit } from "@/lib/server/audit";
import { endSession } from "@/lib/server/auth/session";
import { route } from "@/lib/server/route";

export const POST = route("session", async ({ session, correlationId }) => {
  await endSession(session);
  if (!session.isDemo) {
    await audit(session.db, { userId: session.userId, action: "auth.signed_out", correlationId });
  }
  return new NextResponse(null, { status: 204 });
});
