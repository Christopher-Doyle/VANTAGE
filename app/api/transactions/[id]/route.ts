import { errors, json, readJson } from "@/lib/server/http";
import {
  etagFor,
  getTransaction,
  parseIfMatch,
  patchSchema,
  updateTransaction,
} from "@/lib/server/repos/transactions";
import { route } from "@/lib/server/route";

type Params = { id: string };

export const GET = route<Params>("session", async ({ params, session, correlationId }) => {
  const transaction = await getTransaction(session.db, session.userId, params.id);
  return json(transaction, { correlationId, headers: { etag: etagFor(transaction.version) } });
});

/**
 * Recategorise or split. Requires If-Match with the ETag from the last read; a stale
 * version is a 409 so a concurrent edit is never silently overwritten.
 */
export const PATCH = route<Params>(
  "session",
  async ({ request, params, session, correlationId }) => {
    const expectedVersion = parseIfMatch(request.headers.get("if-match"));
    if (expectedVersion === null) {
      throw errors.badRequest(
        'Send the If-Match header with the ETag you last read, for example "v1".',
      );
    }
    const body = patchSchema.parse(await readJson(request, 32_768));
    const transaction = await updateTransaction({
      db: session.db,
      userId: session.userId,
      id: params.id,
      expectedVersion,
      body,
      correlationId,
    });
    return json(transaction, { correlationId, headers: { etag: etagFor(transaction.version) } });
  },
);
