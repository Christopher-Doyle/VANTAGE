import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { ownerQuery, resetOwnerDb } from "../helpers/db";
import { importCsv } from "../helpers/imports";
import { demoClient, ownerClient, type Client } from "../helpers/session";

test.describe.configure({ mode: "serial" });

let owner: Client;
let categories: { id: string; name: string; type: string }[];
const category = (name: string) => categories.find((c) => c.name === name)!.id;
const groceriesNov = randomUUID();

const STATEMENT = [
  "Date,Description,Amount",
  "2026-10-20,FRESHCO MARKET PURCHASE,-50.00",
  "2026-11-03,SALARY KESTREL LOGISTICS,25000.00",
  "2026-11-08,FRESHCO MARKET PURCHASE,-412.35",
  "2026-11-15,FRESHCO MARKET PURCHASE,-87.65",
  "2026-11-16,FRESHCO MARKET REFUND,20.00",
  "2026-11-20,TRANSFER TO SAVINGS,-3000.00",
  "2026-11-22,UNKNOWN MERCHANT,-10.01",
].join("\n");

function put(id: string, data: unknown, etag?: string) {
  return owner.api.put(`/api/budgets/${id}`, {
    headers: { "x-csrf-token": owner.csrf, ...(etag ? { "if-match": etag } : {}) },
    data,
  });
}

type Line = {
  categoryId: string;
  spentMinor: string;
  budget: null | { id: string; version: number; evaluation: Record<string, string | number> };
};

async function budgetsFor(month: string) {
  const response = await owner.api.get(`/api/budgets?month=${month}`);
  expect(response.status()).toBe(200);
  return (await response.json()) as {
    lines: Line[];
    totals: Record<string, string>;
    canCopyFromPrevious: boolean;
  };
}

test.beforeAll(async () => {
  await resetOwnerDb();
  owner = await ownerClient();
  categories = (await (await owner.api.get("/api/categories")).json()).items;
  const headers = { "x-csrf-token": owner.csrf };
  for (const [name, value, cat] of [
    ["Groceries", "FRESHCO", "Groceries"],
    ["Salary", "SALARY", "Salary"],
    ["Transfers", "TRANSFER", "Transfers"],
  ] as const) {
    const response = await owner.api.post("/api/rules", {
      headers,
      data: {
        name,
        matcher: { field: "description", operator: "contains", value },
        categoryId: category(cat),
      },
    });
    expect(response.status()).toBe(201);
  }
  const [account] = await ownerQuery<{ id: string }>(`SELECT id FROM account LIMIT 1`);
  await importCsv(owner, account!.id, STATEMENT);
});

test.describe("budgets (VA-F05)", () => {
  test("imported expenses reduce the month's budget by the exact cents (acceptance)", async () => {
    const created = await put(groceriesNov, {
      categoryId: category("Groceries"),
      month: "2026-11",
      limitMinor: "200000",
    });
    expect(created.status()).toBe(201);
    expect(created.headers()["etag"]).toBe('"v1"');

    const { lines, totals } = await budgetsFor("2026-11");
    const groceries = lines.find((l) => l.categoryId === category("Groceries"))!;
    // 412,35 + 87,65 − 20,00 refund; October's purchase does not count.
    expect(groceries.spentMinor).toBe("48000");
    expect(groceries.budget!.evaluation).toMatchObject({
      limitMinor: "200000",
      spentMinor: "48000",
      remainingMinor: "152000",
      usedPercent: 24,
      status: "on_track",
    });
    expect(totals).toMatchObject({
      limitMinor: "200000",
      spentMinor: "48000",
      remainingMinor: "152000",
    });
    // Categories without a budget still show what was spent.
    expect(lines.every((l) => l.categoryId !== category("Salary"))).toBe(true);
  });

  test("replacing a budget needs the current version", async () => {
    const body = { categoryId: category("Groceries"), month: "2026-11", limitMinor: "50000" };
    expect((await put(groceriesNov, body)).status()).toBe(428);
    const updated = await put(groceriesNov, body, '"v1"');
    expect(updated.status()).toBe(200);
    expect(updated.headers()["etag"]).toBe('"v2"');
    expect((await put(groceriesNov, body, '"v1"')).status()).toBe(409);

    const { lines } = await budgetsFor("2026-11");
    const evaluation = lines.find((l) => l.categoryId === category("Groceries"))!.budget!
      .evaluation;
    expect(evaluation).toMatchObject({
      remainingMinor: "2000",
      usedPercent: 96,
      status: "warning",
    });
  });

  test("rejects invalid budgets and refuses to move one", async () => {
    const base = { categoryId: category("Groceries"), month: "2026-11", limitMinor: "100" };
    const cases: [string, unknown, number][] = [
      [randomUUID(), { ...base, categoryId: category("Salary") }, 400],
      [randomUUID(), { ...base, limitMinor: "-1" }, 400],
      [randomUUID(), { ...base, limitMinor: "12.50" }, 400],
      [randomUUID(), { ...base, limitMinor: "9999999999999999" }, 400],
      [randomUUID(), { ...base, month: "2026-13" }, 400],
      [randomUUID(), { ...base, extra: true }, 400],
      [randomUUID(), base, 409],
      ["not-a-uuid", base, 404],
    ];
    for (const [id, body, status] of cases) {
      expect((await put(id, body)).status(), JSON.stringify(body)).toBe(status);
    }
    const moved = await put(groceriesNov, { ...base, month: "2026-12" }, '"v2"');
    expect(moved.status()).toBe(400);
  });

  test("copies last month's budgets once and carries unspent allowance", async () => {
    const before = await budgetsFor("2026-12");
    expect(before.canCopyFromPrevious).toBe(true);
    const copy = await owner.api.post("/api/budgets/copy", {
      headers: { "x-csrf-token": owner.csrf },
      data: { month: "2026-12" },
    });
    expect(await copy.json()).toEqual({ copied: 1 });
    const again = await owner.api.post("/api/budgets/copy", {
      headers: { "x-csrf-token": owner.csrf },
      data: { month: "2026-12" },
    });
    expect(await again.json()).toEqual({ copied: 0 });

    const december = (await budgetsFor("2026-12")).lines.find(
      (l) => l.categoryId === category("Groceries"),
    )!;
    const rolled = await put(
      december.budget!.id,
      {
        categoryId: category("Groceries"),
        month: "2026-12",
        limitMinor: "50000",
        rolloverMode: "carry_unspent",
      },
      `"v${december.budget!.version}"`,
    );
    expect(rolled.status()).toBe(200);
    const after = (await budgetsFor("2026-12")).lines.find(
      (l) => l.categoryId === category("Groceries"),
    )!;
    // November left R20,00 unspent of R500,00.
    expect(after.budget!.evaluation).toMatchObject({
      carriedInMinor: "2000",
      availableMinor: "52000",
    });
  });

  test("deleting a budget removes it", async () => {
    const response = await owner.api.delete(`/api/budgets/${groceriesNov}`, {
      headers: { "x-csrf-token": owner.csrf },
    });
    expect(response.status()).toBe(204);
    const { lines } = await budgetsFor("2026-11");
    expect(lines.find((l) => l.categoryId === category("Groceries"))!.budget).toBeNull();
  });
});

test.describe("monthly summary (VA-F06)", () => {
  test("adds up income, spending and savings in exact cents and leaves transfers out", async () => {
    const response = await owner.api.get("/api/summary?month=2026-11");
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.current).toMatchObject({
      month: "2026-11",
      incomeMinor: "2500000",
      expensesMinor: "-49001",
      savingsMinor: "2450999",
      transfersMinor: "-300000",
      uncategorisedCount: 1,
      rowCount: 6,
    });
    expect(body.previous).toMatchObject({ month: "2026-10", expensesMinor: "-5000" });
    expect(body.deltas.expensesMinor).toBe("-44001");
    expect(body.trend).toHaveLength(6);
    expect(body.trend.map((m: { month: string }) => m.month)).toEqual([
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
    expect(body.coverage).toEqual({ first: "2026-10-20", last: "2026-11-22" });
    const uncategorised = body.current.byCategory.find(
      (c: { categoryId: string | null }) => c.categoryId === null,
    );
    expect(uncategorised).toMatchObject({ kind: "expense", totalMinor: "-1001" });
  });

  test("validates the month and rejects unknown parameters", async () => {
    expect((await owner.api.get("/api/summary?month=2026-1")).status()).toBe(400);
    expect((await owner.api.get("/api/summary?month=2026-11&account=x")).status()).toBe(400);
  });
});

test.describe("budgets, summary and the demo (VA-N02)", () => {
  test("the demo reads its own synthetic figures and cannot change budgets", async () => {
    const demo = await demoClient();
    const summary = await (await demo.api.get("/api/summary?month=2026-11")).json();
    const ownerAccounts = await ownerQuery<{ id: string }>(`SELECT id FROM account`);
    const demoIds = summary.accounts.map((a: { id: string }) => a.id);
    expect(demoIds.length).toBeGreaterThan(0);
    for (const { id } of ownerAccounts) expect(demoIds).not.toContain(id);
    expect(summary.current.incomeMinor).not.toBe("2500000");
    const budgets = await (await demo.api.get("/api/budgets?month=2026-11")).json();
    const line = budgets.lines.find((l: Line) => l.budget)!;
    const write = await demo.api.put(`/api/budgets/${line.budget.id}`, {
      headers: { "x-csrf-token": demo.csrf, "if-match": `"v${line.budget.version}"` },
      data: { categoryId: line.categoryId, month: "2026-11", limitMinor: "1" },
    });
    expect(write.status()).toBe(403);
    const copy = await demo.api.post("/api/budgets/copy", {
      headers: { "x-csrf-token": demo.csrf },
      data: { month: "2026-12" },
    });
    expect(copy.status()).toBe(403);
  });
});
