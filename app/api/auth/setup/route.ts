import { audit } from "@/lib/server/audit";
import { wantsSecureCookies } from "@/lib/server/origin";
import { hashPassword, setupSchema } from "@/lib/server/auth/credentials";
import { startSession } from "@/lib/server/auth/session";
import { getConfig } from "@/lib/server/config";
import { getDb } from "@/lib/server/db";
import { errors, json, readJson } from "@/lib/server/http";
import { DEFAULT_CATEGORIES } from "@/lib/server/repos/defaults";
import { route } from "@/lib/server/route";

/** First run only: creates the single local owner profile, a first account and starter categories. */
export const POST = route("public", async ({ request, correlationId }) => {
  if (getConfig().DEMO_MODE) throw errors.forbidden("Setup is disabled in demo mode.");
  const input = setupSchema.parse(await readJson(request, 16_384));
  const db = getDb("owner");
  const passwordHash = await hashPassword(input.password);

  const user = await db.$transaction(async (tx) => {
    // Serialise concurrent first-run attempts so only one owner can ever be created.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(724001)`;
    if ((await tx.user.count()) > 0) {
      throw errors.conflict("owner_exists", "An owner profile already exists. Sign in instead.");
    }
    const created = await tx.user.create({ data: { email: input.email, passwordHash } });
    await tx.account.create({
      data: { userId: created.id, label: input.accountLabel, currencyCode: input.currencyCode },
    });
    await tx.category.createMany({
      data: DEFAULT_CATEGORIES.map((category, index) => ({
        ...category,
        userId: created.id,
        colorIndex: index % 10,
      })),
    });
    await audit(tx, { userId: created.id, action: "owner.created", correlationId });
    return created;
  });

  const { csrfToken } = await startSession(
    "owner",
    user.id,
    wantsSecureCookies(request.nextUrl.protocol),
  );
  return json({ user: { email: user.email }, csrfToken }, { status: 201, correlationId });
});
