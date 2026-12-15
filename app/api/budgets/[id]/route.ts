import { json, readJson } from "@/lib/server/http";
import { deleteBudget, putBudget, putBudgetSchema } from "@/lib/server/repos/budgets";
import { parseIfMatch } from "@/lib/server/repos/transactions";
import { route } from "@/lib/server/route";

type Params = { id: string };

/**
 * Creates a budget with a client-chosen id (201) or replaces its limit and rollover (200).
 * Replacing requires If-Match with the version last read; a stale version is a 409.
 */
export const PUT = route<Params>("owner", async ({ request, params, session, correlationId }) => {
  const body = putBudgetSchema.parse(await readJson(request, 4_096));
  const { budget, created } = await putBudget({
    db: session.db,
    userId: session.userId,
    id: params.id,
    expectedVersion: parseIfMatch(request.headers.get("if-match")),
    body,
    correlationId,
  });
  return json(budget, {
    status: created ? 201 : 200,
    correlationId,
    headers: { etag: `"v${budget.version}"` },
  });
});

export const DELETE = route<Params>("owner", async ({ params, session, correlationId }) => {
  await deleteBudget({ db: session.db, userId: session.userId, id: params.id, correlationId });
  return new Response(null, { status: 204, headers: { "x-correlation-id": correlationId } });
});
