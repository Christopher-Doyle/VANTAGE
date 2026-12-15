import { NextResponse } from "next/server";
import { toIsoDate } from "@/lib/domain/dates";
import { audit } from "@/lib/server/audit";
import {
  buildCsvExport,
  buildJsonExport,
  exportQuerySchema,
} from "@/lib/server/repos/account-data";
import { route } from "@/lib/server/route";

/**
 * Downloads everything the signed-in user has stored, as JSON (complete) or CSV (the
 * ledger). The demo exports its own synthetic data; it is a read and stores nothing.
 */
export const GET = route("session", async ({ request, session, correlationId }) => {
  const { format } = exportQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
  const stamp = toIsoDate(new Date());
  const prefix = session.isDemo ? "vantage-demo" : "vantage";
  const body =
    format === "json"
      ? JSON.stringify(await buildJsonExport(session.db, session.userId, session.isDemo), null, 2)
      : await buildCsvExport(session.db, session.userId);
  if (!session.isDemo) {
    await audit(session.db, {
      userId: session.userId,
      action: "data.exported",
      correlationId,
      metadata: { format },
    });
  }
  return new NextResponse(body, {
    status: 200,
    headers: {
      "content-type":
        format === "json" ? "application/json; charset=utf-8" : "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${prefix}-export-${stamp}.${format}"`,
      "cache-control": "no-store",
      "x-correlation-id": correlationId,
    },
  });
});
