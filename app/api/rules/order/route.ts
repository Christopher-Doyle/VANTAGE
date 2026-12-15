import { json, readJson } from "@/lib/server/http";
import { reorderRules, reorderSchema } from "@/lib/server/repos/rules";
import { route } from "@/lib/server/route";

/** Replaces the evaluation order; the body lists every rule id, first to run first. */
export const PUT = route("owner", async ({ request, session, correlationId }) => {
  const { ids } = reorderSchema.parse(await readJson(request, 32_768));
  const items = await reorderRules({ db: session.db, userId: session.userId, ids, correlationId });
  return json({ items }, { correlationId });
});
