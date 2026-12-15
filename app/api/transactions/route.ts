import { json } from "@/lib/server/http";
import { listQuerySchema, listTransactions } from "@/lib/server/repos/transactions";
import { route } from "@/lib/server/route";

/** Cursor-paginated ledger for one account, newest first, with a bounded page size. */
export const GET = route("session", async ({ request, session, correlationId }) => {
  const query = listQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
  const page = await listTransactions(session.db, session.userId, query);
  return json(page, { correlationId });
});
