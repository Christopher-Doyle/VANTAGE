import { json, readJson } from "@/lib/server/http";
import { createRule, createRuleSchema, listRules } from "@/lib/server/repos/rules";
import { route } from "@/lib/server/route";

export const GET = route("session", async ({ session, correlationId }) => {
  return json({ items: await listRules(session.db, session.userId) }, { correlationId });
});

/** Adds a rule at the end of the evaluation order. */
export const POST = route("owner", async ({ request, session, correlationId }) => {
  const body = createRuleSchema.parse(await readJson(request, 16_384));
  const rule = await createRule({ db: session.db, userId: session.userId, body, correlationId });
  return json(rule, { status: 201, correlationId });
});
