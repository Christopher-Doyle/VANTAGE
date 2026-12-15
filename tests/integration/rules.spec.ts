import { expect, test } from "@playwright/test";
import { demoQuery, ownerQuery, resetOwnerDb } from "../helpers/db";
import { importCsv } from "../helpers/imports";
import { demoClient, ownerClient, type Client } from "../helpers/session";

test.describe.configure({ mode: "serial" });

let owner: Client;
let accountId: string;
let categories: { id: string; name: string }[];
const category = (name: string) => categories.find((c) => c.name === name)!.id;
const ids: Record<string, string> = {};

const STATEMENT = [
  "Date,Description,Amount",
  "2026-11-02,HARDWARE STORE TOOLS,-100.00",
  "2026-11-04,CORNER STORE SNACKS,-35.50",
  "2026-11-05,PARKING GARAGE,-20.00",
].join("\n");

function post(path: string, data?: unknown) {
  return owner.api.post(path, { headers: { "x-csrf-token": owner.csrf }, data });
}

async function categoryOf(description: string) {
  const [row] = await ownerQuery<{ name: string | null; by: string; rule: string | null }>(
    `SELECT c.name, t.categorised_by::text AS by, t.rule_id::text AS rule
       FROM "transaction" t
       JOIN transaction_split s ON s.transaction_id = t.id
       LEFT JOIN category c ON c.id = s.category_id
      WHERE t.description = $1`,
    [description],
  );
  return row!;
}

test.beforeAll(async () => {
  await resetOwnerDb();
  owner = await ownerClient();
  const [account] = await ownerQuery<{ id: string }>(`SELECT id FROM account LIMIT 1`);
  accountId = account!.id;
  await importCsv(owner, accountId, STATEMENT);
  categories = (await (await owner.api.get("/api/categories")).json()).items;
});

test.describe("rule management (VA-F09)", () => {
  test("creates rules at the end of the order", async () => {
    const hardware = await post("/api/rules", {
      name: "Hardware",
      matcher: {
        field: "description",
        operator: "contains",
        value: "Hardware",
        direction: "debit",
      },
      categoryId: category("Utilities"),
    });
    expect(hardware.status()).toBe(201);
    const body = await hardware.json();
    expect(body).toMatchObject({ priority: 1, enabled: true });
    expect(body.matcher.value).toBe("HARDWARE");
    ids.hardware = body.id;

    const store = await post("/api/rules", {
      name: "Any store",
      matcher: { field: "description", operator: "contains", value: "store" },
      categoryId: category("Groceries"),
    });
    expect((await store.json()).priority).toBe(2);
    ids.store = (await store.json()).id;
  });

  test("rejects invalid, oversized and foreign input", async () => {
    const base = { name: "x", categoryId: category("Groceries") };
    const cases = [
      { ...base, matcher: { field: "description", operator: "contains", value: "   " } },
      { ...base, matcher: { field: "description", operator: "regex", value: "a+" } },
      { ...base, matcher: { field: "description", operator: "contains", value: "a".repeat(600) } },
      { ...base, matcher: { field: "amount", operator: "contains", value: "1" } },
      {
        ...base,
        matcher: {
          field: "description",
          operator: "contains",
          value: "a",
          minAbsMinor: "500",
          maxAbsMinor: "100",
        },
      },
      { ...base, matcher: { field: "description", operator: "contains", value: "a" }, priority: 1 },
      {
        ...base,
        matcher: { field: "description", operator: "contains", value: "a" },
        categoryId: "00000000-0000-4000-8000-000000000000",
      },
    ];
    for (const body of cases) {
      expect((await post("/api/rules", body)).status(), JSON.stringify(body).slice(0, 80)).toBe(
        400,
      );
    }
  });

  test("applying rules uses the first match in priority order", async () => {
    const response = await post("/api/rules/apply");
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({ checked: 3, changed: 2, cleared: 0 });
    expect(await categoryOf("HARDWARE STORE TOOLS")).toMatchObject({
      name: "Utilities",
      by: "rule",
      rule: ids.hardware,
    });
    expect(await categoryOf("CORNER STORE SNACKS")).toMatchObject({
      name: "Groceries",
      by: "rule",
    });
    expect(await categoryOf("PARKING GARAGE")).toMatchObject({ name: null, by: "none" });
  });

  test("reordering changes which rule wins", async () => {
    const response = await owner.api.put("/api/rules/order", {
      headers: { "x-csrf-token": owner.csrf },
      data: { ids: [ids.store, ids.hardware] },
    });
    expect(response.status()).toBe(200);
    expect((await response.json()).items.map((r: { id: string }) => r.id)).toEqual([
      ids.store,
      ids.hardware,
    ]);
    await post("/api/rules/apply");
    expect(await categoryOf("HARDWARE STORE TOOLS")).toMatchObject({
      name: "Groceries",
      rule: ids.store,
    });
  });

  test("a reorder must list every rule exactly once", async () => {
    for (const list of [
      [ids.store],
      [ids.store, ids.store],
      [ids.store, ids.hardware, "00000000-0000-4000-8000-000000000000"],
    ]) {
      const response = await owner.api.put("/api/rules/order", {
        headers: { "x-csrf-token": owner.csrf },
        data: { ids: list },
      });
      expect(response.status()).toBe(400);
    }
  });

  test("manual choices survive, and rule results clear when nothing matches", async () => {
    const [tx] = await ownerQuery<{ id: string; version: number }>(
      `SELECT id, version FROM "transaction" WHERE description = 'CORNER STORE SNACKS'`,
    );
    const manual = await owner.api.patch(`/api/transactions/${tx!.id}`, {
      headers: { "x-csrf-token": owner.csrf, "if-match": `"v${tx!.version}"` },
      data: { categoryId: category("Eating out") },
    });
    expect(manual.status()).toBe(200);

    for (const id of [ids.store, ids.hardware]) {
      const off = await owner.api.patch(`/api/rules/${id}`, {
        headers: { "x-csrf-token": owner.csrf },
        data: { enabled: false },
      });
      expect(off.status()).toBe(200);
    }
    const applied = await (await post("/api/rules/apply")).json();
    expect(applied).toMatchObject({ cleared: 1, skippedManual: 1 });
    expect(await categoryOf("HARDWARE STORE TOOLS")).toMatchObject({
      name: null,
      by: "none",
      rule: null,
    });
    expect(await categoryOf("CORNER STORE SNACKS")).toMatchObject({
      name: "Eating out",
      by: "manual",
    });
  });

  test("new imports are categorised by the enabled rules", async () => {
    await owner.api.patch(`/api/rules/${ids.hardware}`, {
      headers: { "x-csrf-token": owner.csrf },
      data: { enabled: true },
    });
    const outcome = await importCsv(
      owner,
      accountId,
      "Date,Description,Amount\n2026-11-09,HARDWARE CITY,-55.00\n",
    );
    expect(outcome.counts).toMatchObject({ inserted: 1, categorisedByRules: 1 });
    expect(await categoryOf("HARDWARE CITY")).toMatchObject({ name: "Utilities", by: "rule" });
  });

  test("deleting a rule keeps the categories it gave", async () => {
    const response = await owner.api.delete(`/api/rules/${ids.hardware}`, {
      headers: { "x-csrf-token": owner.csrf },
    });
    expect(response.status()).toBe(204);
    expect(await categoryOf("HARDWARE CITY")).toMatchObject({
      name: "Utilities",
      by: "rule",
      rule: null,
    });
    const again = await owner.api.delete(`/api/rules/${ids.hardware}`, {
      headers: { "x-csrf-token": owner.csrf },
    });
    expect(again.status()).toBe(404);
  });
});

test.describe("rules and the demo (VA-N02)", () => {
  test("the demo sees only its synthetic rules and cannot change them", async () => {
    const demo = await demoClient();
    const listed = await (await demo.api.get("/api/rules")).json();
    const [demoCount] = await demoQuery<{ n: string }>(
      `SELECT count(*)::text AS n FROM categorisation_rule`,
    );
    expect(listed.items).toHaveLength(Number(demoCount!.n));
    expect(listed.items.map((r: { id: string }) => r.id)).not.toContain(ids.store);

    const headers = { "x-csrf-token": demo.csrf };
    const create = await demo.api.post("/api/rules", {
      headers,
      data: {
        name: "x",
        matcher: { field: "description", operator: "contains", value: "x" },
        categoryId: listed.items[0].categoryId,
      },
    });
    expect(create.status()).toBe(403);
    expect((await demo.api.post("/api/rules/apply", { headers })).status()).toBe(403);
    expect(
      (
        await demo.api.patch(`/api/rules/${listed.items[0].id}`, {
          headers,
          data: { enabled: false },
        })
      ).status(),
    ).toBe(403);
    expect((await demo.api.delete(`/api/rules/${listed.items[0].id}`, { headers })).status()).toBe(
      403,
    );
  });
});
