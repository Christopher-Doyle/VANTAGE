import { readMultipart } from "@/lib/server/body";
import { json } from "@/lib/server/http";
import {
  MAX_REQUEST_BYTES,
  parseFields,
  previewFieldsSchema,
  previewImport,
} from "@/lib/server/import/service";
import { route } from "@/lib/server/route";

/**
 * Parses an uploaded statement and returns a suggested mapping, a sample, parse errors per
 * line and the duplicate review plan. Nothing is stored; the file is discarded afterwards.
 * Available in the demo too, against the synthetic account.
 */
export const POST = route("session", async ({ request, session, correlationId }) => {
  const upload = await readMultipart(request, MAX_REQUEST_BYTES);
  const fields = parseFields(previewFieldsSchema, upload.fields);
  const result = await previewImport(
    session.db,
    session.userId,
    fields.accountId,
    upload.file,
    fields.mapping,
  );
  return json(result, { correlationId });
});
