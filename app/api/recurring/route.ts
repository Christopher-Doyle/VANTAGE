import { z } from "zod";
import { json, readJson } from "@/lib/server/http";
import {
  createRecurring,
  createRecurringSchema,
  listRecurring,
} from "@/lib/server/repos/recurring";
import { route } from "@/lib/server/route";

const listQuery = z.object({ accountId: z.uuid() }).strict();

/** Recurring items scheduled for one account. */
export const GET = route("session", async ({ request, session, correlationId }) => {
  const { accountId } = listQuery.parse(Object.fromEntries(request.nextUrl.searchParams));
  const items = await listRecurring(session.db, session.userId, accountId);
  return json({ items }, { correlationId });
});

export const POST = route("owner", async ({ request, session, correlationId }) => {
  const body = createRecurringSchema.parse(await readJson(request, 4_096));
  const item = await createRecurring({
    db: session.db,
    userId: session.userId,
    body,
    correlationId,
  });
  return json(item, { status: 201, correlationId });
});
