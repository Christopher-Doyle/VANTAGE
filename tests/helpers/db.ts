import { Client } from "pg";
// @ts-expect-error -- plain ESM helper shared with the test server script
import { testEnv } from "../../scripts/test-env.mjs";

const env = testEnv() as { TEST_DATABASE_URL: string; TEST_DEMO_DATABASE_URL: string };

const TABLES = [
  "audit_event",
  "forecast_run",
  "recurring_item",
  "transaction_split",
  "transaction",
  "import_batch",
  "categorisation_rule",
  "budget",
  "category",
  "account",
  "session",
  "login_throttle",
  "user",
];

async function withClient<T>(url: string, fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Empties the owner test database (never the developer's real database). */
export async function resetOwnerDb(): Promise<void> {
  await withClient(env.TEST_DATABASE_URL, (c) =>
    c.query(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} CASCADE`),
  );
}

export async function ownerQuery<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return withClient(env.TEST_DATABASE_URL, async (c) => (await c.query(sql, params)).rows as T[]);
}

export async function demoQuery<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return withClient(
    env.TEST_DEMO_DATABASE_URL,
    async (c) => (await c.query(sql, params)).rows as T[],
  );
}
