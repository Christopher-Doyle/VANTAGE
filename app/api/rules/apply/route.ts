import { json } from "@/lib/server/http";
import { applyRules } from "@/lib/server/repos/rules";
import { route } from "@/lib/server/route";

/** Re-runs the rules over existing transactions, leaving manual choices and splits alone. */
export const POST = route("owner", async ({ session, correlationId }) => {
  const outcome = await applyRules({ db: session.db, userId: session.userId, correlationId });
  return json(outcome, { correlationId });
});
