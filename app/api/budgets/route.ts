import { z } from "zod";
import { isYearMonth } from "@/lib/domain/dates";
import { json } from "@/lib/server/http";
import { currentMonth } from "@/lib/server/page-context";
import { getBudgets } from "@/lib/server/repos/budgets";
import { route } from "@/lib/server/route";

const querySchema = z
  .object({ month: z.string().refine(isYearMonth, "Use YYYY-MM").optional() })
  .strict();

/** Every spending category for a month with its budget, if any, and what was spent. */
export const GET = route("session", async ({ request, session, correlationId }) => {
  const { month } = querySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
  return json(await getBudgets(session.db, session.userId, month ?? currentMonth()), {
    correlationId,
  });
});
