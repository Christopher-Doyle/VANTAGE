import { z } from "zod";
import { isYearMonth } from "@/lib/domain/dates";
import { json } from "@/lib/server/http";
import { currentMonth } from "@/lib/server/page-context";
import { getSummary } from "@/lib/server/repos/summary";
import { route } from "@/lib/server/route";

const querySchema = z
  .object({ month: z.string().refine(isYearMonth, "Use YYYY-MM").optional() })
  .strict();

/** Month totals across the owner's accounts in the reporting currency, with a 6-month trend. */
export const GET = route("session", async ({ request, session, correlationId }) => {
  const { month } = querySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
  const summary = await getSummary(session.db, session.userId, month ?? currentMonth());
  return json(summary, { correlationId });
});
