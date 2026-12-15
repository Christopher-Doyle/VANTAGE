import { cookies } from "next/headers";
import { OWNER_COOKIE } from "@/lib/server/auth/session";
import { json, readJson } from "@/lib/server/http";
import { deleteAccountSchema, deleteAllData } from "@/lib/server/repos/account-data";
import { route } from "@/lib/server/route";

/**
 * Permanently deletes the owner profile and everything stored with it. Requires the typed
 * confirmation phrase and the current password; returns what was deleted, by kind.
 */
export const DELETE = route("owner", async ({ request, session, correlationId }) => {
  const body = deleteAccountSchema.parse(await readJson(request, 4_096));
  const deleted = await deleteAllData({
    db: session.db,
    userId: session.userId,
    body,
    correlationId,
  });
  (await cookies()).delete(OWNER_COOKIE);
  return json({ deleted }, { correlationId });
});
