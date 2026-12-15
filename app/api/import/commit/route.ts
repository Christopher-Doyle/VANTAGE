import { readMultipart } from "@/lib/server/body";
import { getConfig } from "@/lib/server/config";
import { json } from "@/lib/server/http";
import {
  commitFieldsSchema,
  commitImport,
  MAX_REQUEST_BYTES,
  parseFields,
} from "@/lib/server/import/service";
import { route } from "@/lib/server/route";

/**
 * Commits a previewed import atomically. Owner only: the demo is read-only for imports.
 * The same idempotency key with the same content replays the earlier outcome (200); a new
 * commit returns 201.
 */
export const POST = route("owner", async ({ request, session, correlationId }) => {
  const upload = await readMultipart(request, MAX_REQUEST_BYTES);
  const fields = parseFields(commitFieldsSchema, upload.fields);
  const outcome = await commitImport({
    db: session.db,
    userId: session.userId,
    accountId: fields.accountId,
    bytes: upload.file,
    mapping: fields.mapping,
    decisions: fields.decisions,
    idempotencyKey: fields.idempotencyKey,
    correlationId,
    // Fault injection exists only for the automated rollback test.
    injectFault:
      getConfig().APP_ENV === "test" && request.headers.get("x-test-fault") === "after-insert",
  });
  return json(outcome, { status: outcome.replayed ? 200 : 201, correlationId });
});
