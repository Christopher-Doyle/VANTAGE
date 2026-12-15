import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { ownerQuery, resetOwnerDb } from "../helpers/db";
import { demoClient, ownerClient, type Client } from "../helpers/session";

test.describe.configure({ mode: "serial" });

const fixture = (name: string) => readFileSync(join(process.cwd(), "fixtures", "csv", name));
const HUNDRED = fixture("synthetic-zar-100-rows.csv");

let owner: Client;
let accountId: string;

function file(buffer: Buffer, name = "statement.csv") {
  return { name, mimeType: "text/csv", buffer };
}

async function preview(client: Client, account: string, buffer: Buffer, mapping?: unknown) {
  return client.api.post("/api/import/preview", {
    headers: { "x-csrf-token": client.csrf },
    multipart: {
      file: file(buffer),
      accountId: account,
      ...(mapping ? { mapping: JSON.stringify(mapping) } : {}),
    },
  });
}

async function commit(
  client: Client,
  body: { buffer: Buffer; mapping: unknown; key: string; decisions?: Record<string, string> },
  headers: Record<string, string> = {},
) {
  return client.api.post("/api/import/commit", {
    headers: { "x-csrf-token": client.csrf, ...headers },
    multipart: {
      file: file(body.buffer),
      accountId,
      mapping: JSON.stringify(body.mapping),
      decisions: JSON.stringify(body.decisions ?? {}),
      idempotencyKey: body.key,
    },
  });
}

async function countTransactions(): Promise<number> {
  const [row] = await ownerQuery<{ n: string }>(
    `SELECT count(*)::text AS n FROM "transaction" WHERE account_id = $1`,
    [accountId],
  );
  return Number(row?.n ?? 0);
}

let hundredMapping: unknown;

test.beforeAll(async () => {
  await resetOwnerDb();
  owner = await ownerClient();
  const [account] = await ownerQuery<{ id: string }>(`SELECT id FROM account LIMIT 1`);
  accountId = account!.id;
});

test.describe("import preview (VA-F02)", () => {
  test("suggests a mapping and a duplicate plan without storing anything", async () => {
    const response = await preview(owner, accountId, HUNDRED);
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.mapping).toMatchObject({
      hasHeader: true,
      amountMode: "signed",
      dateFormat: "YYYY-MM-DD",
    });
    expect(body.header).toEqual(["Date", "Description", "Amount", "Balance"]);
    expect(body.rowCount).toBe(100);
    expect(body.sample).toHaveLength(20);
    expect(body.plan.counts).toEqual({ total: 100, new: 100, duplicate: 0, possibleDuplicate: 0 });
    expect(typeof body.plan.rows[0].amountMinor).toBe("string");
    expect(body.fileHash).toMatch(/^[0-9a-f]{64}$/);
    expect(body.mappingSource).toBe("detected");
    hundredMapping = body.mapping;
    expect(await countTransactions()).toBe(0);
    const [batches] = await ownerQuery<{ n: string }>(
      `SELECT count(*)::text AS n FROM import_batch`,
    );
    expect(batches?.n).toBe("0");
  });

  test("reports unreadable rows by line", async () => {
    const response = await preview(owner, accountId, fixture("template-with-row-errors.csv"));
    const body = await response.json();
    expect(body.errors.map((e: { line: number; code: string }) => [e.line, e.code])).toEqual([
      [3, "invalid_date"],
      [4, "missing_description"],
      [5, "invalid_amount"],
      [6, "zero_amount"],
    ]);
    expect(body.plan.counts.total).toBe(2);
  });

  test("refuses binary, malformed, oversized and non-multipart uploads", async () => {
    const binary = await preview(owner, accountId, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]));
    expect(binary.status()).toBe(422);
    expect((await binary.json()).error.code).toBe("not_text");

    const malformed = await preview(owner, accountId, fixture("malformed-unterminated-quote.csv"));
    expect(malformed.status()).toBe(422);
    expect((await malformed.json()).error).toMatchObject({ code: "malformed_csv" });

    const huge = await preview(owner, accountId, Buffer.alloc(10 * 1024 * 1024 + 300 * 1024, 0x61));
    expect(huge.status()).toBe(413);

    const json = await owner.api.post("/api/import/preview", {
      headers: { "x-csrf-token": owner.csrf },
      data: { accountId },
    });
    expect(json.status()).toBe(415);
  });

  test("validates fields and hides accounts that are not the caller's", async () => {
    const missing = await owner.api.post("/api/import/preview", {
      headers: { "x-csrf-token": owner.csrf },
      multipart: { accountId },
    });
    expect(missing.status()).toBe(400);
    expect((await missing.json()).error.fields[0].path).toBe("file");

    const foreign = await preview(owner, "00000000-0000-4000-8000-000000000000", HUNDRED);
    expect(foreign.status()).toBe(404);

    const extra = await owner.api.post("/api/import/preview", {
      headers: { "x-csrf-token": owner.csrf },
      multipart: { file: file(HUNDRED), accountId, isAdmin: "true" },
    });
    expect(extra.status()).toBe(400);
  });

  test("requires the CSRF token", async () => {
    const response = await owner.api.post("/api/import/preview", {
      multipart: { file: file(HUNDRED), accountId },
    });
    expect(response.status()).toBe(403);
  });
});

test.describe("import commit (VA-F03)", () => {
  test("rolls back completely when a failure is injected mid-commit", async () => {
    const response = await commit(
      owner,
      { buffer: HUNDRED, mapping: hundredMapping, key: "fault-injection-key-0001" },
      { "x-test-fault": "after-insert" },
    );
    expect(response.status()).toBe(500);
    expect((await response.json()).error.code).toBe("internal_error");
    expect(await countTransactions()).toBe(0);
    const [batch] = await ownerQuery<{ status: string; failure_code: string }>(
      `SELECT status, failure_code FROM import_batch WHERE idempotency_key = $1`,
      ["fault-injection-key-0001"],
    );
    expect(batch).toEqual({ status: "failed", failure_code: "commit_failed" });
  });

  test("a failed key can be retried and then commits all 100 rows exactly once", async () => {
    const response = await commit(owner, {
      buffer: HUNDRED,
      mapping: hundredMapping,
      key: "fault-injection-key-0001",
    });
    expect(response.status()).toBe(201);
    const body = await response.json();
    expect(body.counts).toMatchObject({ inserted: 100, skippedDuplicates: 0, errors: 0 });
    expect(await countTransactions()).toBe(100);

    // Totals match the file to the cent, and every transaction has one balanced split.
    const [sums] = await ownerQuery<{ total: string; splits: string; unbalanced: string }>(
      `SELECT
         (SELECT sum(amount_minor)::text FROM "transaction" WHERE account_id = $1) AS total,
         (SELECT count(*)::text FROM transaction_split s JOIN "transaction" t ON t.id = s.transaction_id WHERE t.account_id = $1) AS splits,
         (SELECT count(*)::text FROM "transaction" t WHERE t.account_id = $1 AND t.amount_minor <>
            (SELECT sum(s.amount_minor) FROM transaction_split s WHERE s.transaction_id = t.id)) AS unbalanced`,
      [accountId],
    );
    const lastBalance = HUNDRED.toString("utf8").trim().split("\n").at(-1)!.split(",")[3]!;
    expect(BigInt(sums!.total) + 1_250_000n).toBe(BigInt(lastBalance.replace(".", "")));
    expect(sums!.splits).toBe("100");
    expect(sums!.unbalanced).toBe("0");
  });

  test("retrying with the same key returns the prior outcome", async () => {
    const response = await commit(owner, {
      buffer: HUNDRED,
      mapping: hundredMapping,
      key: "fault-injection-key-0001",
    });
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ replayed: true, counts: { inserted: 100 } });
    expect(await countTransactions()).toBe(100);
  });

  test("reusing a key with different choices is a conflict", async () => {
    const response = await commit(owner, {
      buffer: HUNDRED,
      mapping: hundredMapping,
      key: "fault-injection-key-0001",
      decisions: { "2": "skip" },
    });
    expect(response.status()).toBe(409);
    expect((await response.json()).error.code).toBe("idempotency_conflict");
  });

  test("importing the same file again under a new key adds nothing", async () => {
    const again = await preview(owner, accountId, HUNDRED);
    const body = await again.json();
    expect(body.plan.counts).toMatchObject({ new: 0, duplicate: 100 });
    // The mapping confirmed by the first import is remembered for this layout.
    expect(body.mappingSource).toBe("previous_import");
    expect(body.mapping).toEqual(hundredMapping);

    const response = await commit(owner, {
      buffer: HUNDRED,
      mapping: hundredMapping,
      key: "second-import-key-0002",
    });
    expect(response.status()).toBe(201);
    expect((await response.json()).counts).toMatchObject({ inserted: 0, skippedDuplicates: 100 });
    expect(await countTransactions()).toBe(100);
  });

  test("the demo can preview but not commit", async () => {
    const demo = await demoClient();
    const session = await (await demo.api.get("/api/auth/session")).json();
    expect(session.isDemo).toBe(true);
    const response = await commit(demo, {
      buffer: HUNDRED,
      mapping: hundredMapping,
      key: "demo-attempt-key-0003",
    });
    expect(response.status()).toBe(403);
    expect(await countTransactions()).toBe(100);
  });
});
