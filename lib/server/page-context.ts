import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isYearMonth, yearMonthOf, type YearMonth } from "@/lib/domain/dates";
import { getSession, type SessionContext } from "./auth/session";
import type { Db } from "./db";
import { listAccounts } from "./repos/accounts";

export const ACCOUNT_COOKIE = "vantage-account";

/** The current calendar month on this machine. */
export function currentMonth(): YearMonth {
  const today = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit" }).format(
    new Date(),
  );
  return today.slice(0, 7);
}

/** Most recent month with a transaction in the account, or null when it is empty. */
export async function latestMonth(db: Db, accountId: string): Promise<YearMonth | null> {
  const latest = await db.transaction.findFirst({
    where: { accountId },
    orderBy: [{ postedAt: "desc" }, { id: "desc" }],
    select: { postedAt: true },
  });
  return latest ? yearMonthOf(latest.postedAt) : null;
}

export type PageContext = {
  session: SessionContext;
  accounts: Awaited<ReturnType<typeof listAccounts>>;
  account: Awaited<ReturnType<typeof listAccounts>>[number] | null;
  /** The reporting month: the URL's, else the latest month with data, else this month. */
  month: YearMonth;
  latest: YearMonth | null;
};

/** Resolves the signed-in session, active account and reporting month for a page. */
export async function getPageContext(
  searchParams: { account?: string | string[]; month?: string | string[] },
  path: string,
): Promise<PageContext> {
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(path)}` as never);
  const accounts = await listAccounts(session.db, session.userId);
  const requested =
    (typeof searchParams.account === "string" ? searchParams.account : undefined) ??
    (await cookies()).get(ACCOUNT_COOKIE)?.value;
  const account = accounts.find((a) => a.id === requested) ?? accounts[0] ?? null;
  const latest = account ? await latestMonth(session.db, account.id) : null;
  const fromUrl = typeof searchParams.month === "string" ? searchParams.month : undefined;
  const month = fromUrl && isYearMonth(fromUrl) ? fromUrl : (latest ?? currentMonth());
  return { session, accounts, account, month, latest };
}
