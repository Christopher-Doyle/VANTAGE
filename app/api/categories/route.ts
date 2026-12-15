import { json } from "@/lib/server/http";
import { listCategories } from "@/lib/server/repos/categories";
import { route } from "@/lib/server/route";

export const GET = route("session", async ({ session, correlationId }) => {
  return json({ items: await listCategories(session.db, session.userId) }, { correlationId });
});
