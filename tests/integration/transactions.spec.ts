import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { demoQuery, ownerQuery, resetOwnerDb } from "../helpers/db";
import { importCsv } from "../helpers/imports";
import { demoClient, ownerClient, type Client } from "../helpers/session";

test.describe.configure({ mode: "serial" });

let owner: Client;
let accountId: string;
let categories: { id: string; name: string; type: string }[];

type Tx = {
  id: string;
  postedDate: string;
  amountMinor: string;
  description: string;
  categorisedBy: string;
  version: number;
  splits: { categoryId: string | null; amountMinor: string }[];
};

const category = (name: string) => categories.find((c) => c.name === name)!.id;

async function list(params: Record<string, string>) {
  const query = new URLSearchParams({ accountId, ...params });
  return owner.api.get(`/api/transactions?${query}`);
}

async function patch(id: string, body: unknown, etag?: string) {
  return owner.api.patch(`/api/transactions/${id}`, {
    headers: { "x-csrf-token": owner.csrf, ...(etag ? { "if-match": etag } : {}) },
    data: body,
  });
}

let hardware: Tx;

test.beforeAll(async () => {
  await resetOwnerDb();
  owner = await ownerClient();
  const [account] = await ownerQuery<{ id: string }>(`SELECT id FROM account LIMIT 1`);
  accountId = account!.id;
  const csv = readFileSync(
    join(process.cwd(), "fixtures", "csv", "synthetic-zar-100-rows.csv"),
    "utf8",
  );
  await importCsv(owner, accountId, csv);
  await importCsv(
    owner,
    accountId,
    "Date,Description,Amount\n2026-11-20,HARDWARE STORE TOOLS,-100.00\n",
  );
  categories = (await (await owner.api.get("/api/categories")).json()).items;
});

test.describe("ledger listing (VA-F04)", () => {
  test("pages through every transaction once with a stable cursor", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const response = await list({ limit: "30", ...(cursor ? { cursor } : {}) });
      expect(response.status()).toBe(200);
      const body = (await response.json()) as { items: Tx[]; nextCursor: string | null };
      seen.push(...body.items.map((t) => t.id));
      cursor = body.nextCursor;
      pages += 1;
    } while (cursor && pages < 10);
    expect(pages).toBe(4);
    expect(seen).toHaveLength(101);
    expect(new Set(seen).size).toBe(101);
  });

  test("orders newest first and keeps money as integer strings", async () => {
    const body = await (await list({ limit: "5" })).json();
    const dates = body.items.map((t: Tx) => t.postedDate);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(body.items[0].amountMinor).toMatch(/^-?\d+$/);
  });

  test("filters by month, text, category and kind", async () => {
    const october = await (await list({ month: "2026-10", limit: "100" })).json();
    expect(october.items.every((t: Tx) => t.postedDate.startsWith("2026-10"))).toBe(true);
    expect(october.items.length).toBeGreaterThan(0);

    const salary = await (await list({ q: "salary kestrel" })).json();
    expect(salary.items).toHaveLength(2);

    const income = await (await list({ kind: "income", limit: "100" })).json();
    expect(income.items.every((t: Tx) => BigInt(t.amountMinor) > 0n)).toBe(true);

    const uncategorised = await (await list({ category: "uncategorised", limit: "100" })).json();
    expect(uncategorised.items).toHaveLength(100);
  });

  test("rejects unbounded pages, bad cursors and unknown parameters", async () => {
    expect((await list({ limit: "500" })).status()).toBe(400);
    expect((await list({ cursor: "not-a-cursor" })).status()).toBe(400);
    expect((await list({ sort: "amount" })).status()).toBe(400);
  });
});

test.describe("recategorise and split with ETags (VA-F04)", () => {
  test("returns an ETag and requires If-Match to change anything", async () => {
    const body = await (await list({ q: "hardware store" })).json();
    hardware = body.items[0];
    const read = await owner.api.get(`/api/transactions/${hardware.id}`);
    expect(read.headers()["etag"]).toBe('"v1"');
    const missing = await patch(hardware.id, { categoryId: category("Groceries") });
    expect(missing.status()).toBe(400);
  });

  test("a R100 expense splits into R60 + R40 without creating money (acceptance)", async () => {
    const response = await patch(
      hardware.id,
      {
        splits: [
          { categoryId: category("Groceries"), amountMinor: "-6000", note: "Garden" },
          { categoryId: category("Utilities"), amountMinor: "-4000" },
        ],
      },
      '"v1"',
    );
    expect(response.status()).toBe(200);
    expect(response.headers()["etag"]).toBe('"v2"');
    const updated = (await response.json()) as Tx;
    expect(updated.amountMinor).toBe("-10000");
    expect(updated.categorisedBy).toBe("manual");
    expect(updated.splits.map((s) => s.amountMinor)).toEqual(["-6000", "-4000"]);
    const [sum] = await ownerQuery<{ total: string }>(
      `SELECT sum(amount_minor)::text AS total FROM transaction_split WHERE transaction_id = $1`,
      [hardware.id],
    );
    expect(sum!.total).toBe("-10000");
  });

  test("a stale ETag is a 409 and changes nothing", async () => {
    const response = await patch(hardware.id, { categoryId: category("Groceries") }, '"v1"');
    expect(response.status()).toBe(409);
    expect((await response.json()).error.code).toBe("version_conflict");
    const current = await (await owner.api.get(`/api/transactions/${hardware.id}`)).json();
    expect(current.splits).toHaveLength(2);
  });

  test("splits that do not add up, flip sign or are zero are refused", async () => {
    const cases = [
      [
        { categoryId: null, amountMinor: "-6000" },
        { categoryId: null, amountMinor: "-3999" },
      ],
      [
        { categoryId: null, amountMinor: "-11000" },
        { categoryId: null, amountMinor: "1000" },
      ],
      [
        { categoryId: null, amountMinor: "-10000" },
        { categoryId: null, amountMinor: "0" },
      ],
    ];
    for (const splits of cases) {
      const response = await patch(hardware.id, { splits }, '"v2"');
      expect(response.status()).toBe(422);
      expect((await response.json()).error.code).toBe("invalid_splits");
    }
  });

  test("only the owner's categories and known fields are accepted", async () => {
    const foreign = await patch(
      hardware.id,
      { categoryId: "00000000-0000-4000-8000-000000000000" },
      '"v2"',
    );
    expect(foreign.status()).toBe(400);
    const extra = await patch(hardware.id, { categoryId: null, amountMinor: "1" }, '"v2"');
    expect(extra.status()).toBe(400);
  });

  test("recategorising replaces the splits with one", async () => {
    const response = await patch(hardware.id, { categoryId: category("Groceries") }, '"v2"');
    expect(response.status()).toBe(200);
    const body = (await response.json()) as Tx;
    expect(body.splits).toEqual([
      expect.objectContaining({ categoryId: category("Groceries"), amountMinor: "-10000" }),
    ]);
  });

  test("the database refuses changes to imported money", async () => {
    await expect(
      ownerQuery(`UPDATE "transaction" SET amount_minor = 1 WHERE id = $1`, [hardware.id]),
    ).rejects.toThrow(/financially immutable/);
  });
});

test.describe("owner separation (VA-N02)", () => {
  test("a demo session cannot see or change owner transactions", async () => {
    const demo = await demoClient();
    const read = await demo.api.get(`/api/transactions/${hardware.id}`);
    expect(read.status()).toBe(404);
    const listing = await demo.api.get(`/api/transactions?accountId=${accountId}`);
    expect(listing.status()).toBe(404);
    const write = await demo.api.patch(`/api/transactions/${hardware.id}`, {
      headers: { "x-csrf-token": demo.csrf, "if-match": '"v3"' },
      data: { categoryId: null },
    });
    expect(write.status()).toBe(403);
    const [owned] = await demoQuery<{ n: string }>(
      `SELECT count(*)::text AS n FROM "transaction" WHERE id = $1`,
      [hardware.id],
    );
    expect(owned!.n).toBe("0");
  });

  test("the shared demo cannot change even its own synthetic transactions", async () => {
    const demo = await demoClient();
    const [row] = await demoQuery<{ id: string; version: number }>(
      `SELECT id, version FROM "transaction" LIMIT 1`,
    );
    const write = await demo.api.patch(`/api/transactions/${row!.id}`, {
      headers: { "x-csrf-token": demo.csrf, "if-match": `"v${row!.version}"` },
      data: { categoryId: null },
    });
    expect(write.status()).toBe(403);
    const read = await demo.api.get(`/api/transactions/${row!.id}`);
    expect(read.status()).toBe(200);
  });

  test("signed-out requests are refused", async ({ request }) => {
    expect((await request.get(`/api/transactions?accountId=${accountId}`)).status()).toBe(401);
    expect((await request.get("/api/categories")).status()).toBe(401);
  });
});
