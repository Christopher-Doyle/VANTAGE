import { audit, pruneOldActivity } from "@/lib/server/audit";
import { wantsSecureCookies } from "@/lib/server/origin";
import { burnVerifyTime, signInSchema, verifyPassword } from "@/lib/server/auth/credentials";
import { purgeExpiredSessions, startSession } from "@/lib/server/auth/session";
import { attemptSucceeded, beginAttempt, throttleKeys } from "@/lib/server/auth/throttle";
import { getConfig } from "@/lib/server/config";
import { getDb } from "@/lib/server/db";
import { ApiError, errors, json, readJson } from "@/lib/server/http";
import { route } from "@/lib/server/route";

const INVALID = () => new ApiError(401, "invalid_credentials", "Email or password is incorrect.");

export const POST = route("public", async ({ request, correlationId }) => {
  if (getConfig().DEMO_MODE) throw errors.forbidden("Owner sign-in is disabled in demo mode.");
  const input = signInSchema.parse(await readJson(request, 16_384));
  const db = getDb("owner");
  const [emailKey, globalKey] = throttleKeys(input.email) as [string, string];

  const wait = await beginAttempt(db, [emailKey, globalKey], globalKey);
  if (wait > 0) throw errors.rateLimited(wait);

  const user = input.email ? await db.user.findUnique({ where: { email: input.email } }) : null;
  const valid = user ? await verifyPassword(user.passwordHash, input.password) : false;
  if (!user) await burnVerifyTime(input.password);

  if (!user || !valid) {
    await audit(db, { userId: null, action: "auth.sign_in_failed", correlationId });
    throw INVALID();
  }

  await attemptSucceeded(db, [emailKey, globalKey]);
  await purgeExpiredSessions(db);
  await pruneOldActivity(db, getConfig().RETENTION_DAYS);
  const { csrfToken } = await startSession(
    "owner",
    user.id,
    wantsSecureCookies(request.nextUrl.protocol),
  );
  await audit(db, { userId: user.id, action: "auth.signed_in", correlationId });
  return json({ user: { email: user.email }, csrfToken }, { correlationId });
});
