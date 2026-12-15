import { json, readJson } from "@/lib/server/http";
import { copyBudgetsSchema, copyPreviousBudgets } from "@/lib/server/repos/budgets";
import { route } from "@/lib/server/route";

/** Copies last month's budgets into categories that have none for the given month. */
export const POST = route("owner", async ({ request, session, correlationId }) => {
  const { month } = copyBudgetsSchema.parse(await readJson(request, 1_024));
  const result = await copyPreviousBudgets({
    db: session.db,
    userId: session.userId,
    month,
    correlationId,
  });
  return json(result, { correlationId });
});
