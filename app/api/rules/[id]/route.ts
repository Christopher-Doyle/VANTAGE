import { json, readJson } from "@/lib/server/http";
import { deleteRule, updateRule, updateRuleSchema } from "@/lib/server/repos/rules";
import { route } from "@/lib/server/route";

type Params = { id: string };

export const PATCH = route<Params>("owner", async ({ request, params, session, correlationId }) => {
  const body = updateRuleSchema.parse(await readJson(request, 16_384));
  const rule = await updateRule({
    db: session.db,
    userId: session.userId,
    id: params.id,
    body,
    correlationId,
  });
  return json(rule, { correlationId });
});

export const DELETE = route<Params>("owner", async ({ params, session, correlationId }) => {
  await deleteRule({ db: session.db, userId: session.userId, id: params.id, correlationId });
  return new Response(null, { status: 204, headers: { "x-correlation-id": correlationId } });
});
