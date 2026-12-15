import { deleteRecurring } from "@/lib/server/repos/recurring";
import { route } from "@/lib/server/route";

export const DELETE = route<{ id: string }>("owner", async ({ params, session, correlationId }) => {
  await deleteRecurring({ db: session.db, userId: session.userId, id: params.id, correlationId });
  return new Response(null, { status: 204, headers: { "x-correlation-id": correlationId } });
});
