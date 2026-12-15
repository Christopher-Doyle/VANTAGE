import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { demoQuery, ownerQuery, resetOwnerDb } from "../helpers/db";
import { importCsv } from "../helpers/imports";
import { demoClient, ownerClient, type Client } from "../helpers/session";

test.describe.configure({ mode: "serial" });

let owner: Client;
let accountId: string;
let opening: bigint;
let categories: { id: string; name: string; type: string }[];
const category = (name: string) => categories.find((c) => c.name === name)!.id;

function post(client: Client, path: string, data: unknown) {
  return client.api.post(path, { headers: { "x-csrf-token": client.csrf }, data });
}

async function project(data: Record<string, unknown>, client: Client = owner) {
  const response = await post(client, "/api/forecasts", { accountId, horizonDays: 30, ...data });
  return { status: response.status(), body: await response.json() };
}

test.beforeAll(async () => {
  await resetOwnerDb();
  owner = await ownerClient();
  categories = (await (await owner.api.get("/api/categories")).json()).items;
  const [account] = await ownerQuery<{ id: string; opening_balance_minor: string }>(
    `SELECT id, opening_balance_minor FROM account ORDER BY created_at LIMIT 1`,
  );
  accountId = account!.id;
  opening = BigInt(account!.opening_balance_minor);
  for (const [name, value, cat] of [
    ["Salary", "SALARY", "Salary"],
    ["Groceries", "FRESHCO", "Groceries"],
  ] as const) {
    const response = await post(owner, "/api/rules", {
      name,
      categoryId: category(cat),
      matcher: { field: "description", operator: "contains", value, direction: "any" },
    });
    expect(response.status()).toBe(201);
  }
});

test.describe("forecasts (VA-F07)", () => {
  test("there is no forecast without history, and nothing to save", async () => {
    const empty = await project({});
    expect(empty.status).toBe(200);
    expect(empty.body.result).toMatchObject({ kind: "no_forecast", reason: "no_history" });
    expect((await project({ save: true })).status).toBe(422);
  });

  test("fewer than 30 days of history gives no forecast", async () => {
    await importCsv(
      owner,
      accountId,
      "Date,Description,Amount\n2026-11-01,SALARY ACME,20000.00\n2026-11-20,FRESHCO MARKET,-1000.00\n",
    );
    const { body } = await project({});
    expect(body.result).toMatchObject({
      kind: "no_forecast",
      reason: "under_30_days",
      daysOfHistory: 20,
      asOf: "2026-11-20",
    });
  });

  test("the baseline traces back to the three complete months before the last date", async () => {
    await importCsv(
      owner,
      accountId,
      [
        "Date,Description,Amount",
        "2026-08-01,SALARY ACME,20000.00",
        "2026-08-10,FRESHCO MARKET,-15000.00",
        "2026-09-01,SALARY ACME,20000.00",
        "2026-09-10,FRESHCO MARKET,-17000.00",
        "2026-10-01,SALARY ACME,20000.00",
        "2026-10-10,FRESHCO MARKET,-14000.00",
      ].join("\n"),
    );
    const { status, body } = await project({});
    expect(status).toBe(200);
    expect(body.account).toEqual({ id: accountId, label: expect.any(String), currency: "ZAR" });
    const result = body.result;
    expect(result.kind).toBe("forecast");
    expect(result.asOf).toBe("2026-11-20");
    expect(
      result.observations.map((o: { label: string; residualMinor: string }) => [
        o.label,
        o.residualMinor,
      ]),
    ).toEqual([
      ["2026-08", "500000"],
      ["2026-09", "300000"],
      ["2026-10", "600000"],
    ]);
    // Median of R5 000, R3 000 and R6 000; the band spans the weakest and strongest month.
    expect(result.baselineMonthlyMinor).toBe("500000");
    expect(result.bandMonthlyMinor).toEqual({ low: "300000", high: "600000" });
    // Opening balance plus every imported row: R14 000 from Aug to Oct and R19 000 in Nov.
    expect(result.startBalanceMinor).toBe((opening + 3_300_000n).toString());
    expect(result.series).toHaveLength(30);
    expect(result.series[0].date).toBe("2026-11-21");
    expect(result.series.at(-1).date).toBe("2026-12-20");
    const end = result.end;
    expect(BigInt(end.lowMinor) <= BigInt(end.medianMinor)).toBe(true);
    expect(BigInt(end.medianMinor) <= BigInt(end.highMinor)).toBe(true);
    expect(result.warnings).toEqual([]);
    expect(result.assumptions.map((a: { code: string }) => a.code)).toEqual(
      expect.arrayContaining(["baseline_median", "as_of", "band_range", "recurring_items"]),
    );
    expect(body.savedRun).toBeNull();
  });

  test("scenarios shift income and chosen spending categories by whole percentages", async () => {
    const lessIncome = await project({ scenario: { incomePct: -10 } });
    // R20 000 income less 10% against R15 000 spending in the median month.
    expect(lessIncome.body.result.baselineMonthlyMinor).toBe("300000");
    expect(lessIncome.body.result.assumptions).toContainEqual(
      expect.objectContaining({ code: "scenario", source: "scenario" }),
    );

    const moreGroceries = await project({
      scenario: { categoryPct: { [category("Groceries")]: 20 } },
    });
    expect(moreGroceries.body.result.baselineMonthlyMinor).toBe("200000");
  });

  test("scenarios and horizons are validated", async () => {
    expect((await project({ horizonDays: 45 })).status).toBe(400);
    expect((await project({ scenario: { incomePct: 150 } })).status).toBe(400);
    expect((await project({ scenario: { incomePct: 2.5 } })).status).toBe(400);
    expect((await project({ extra: true })).status).toBe(400);
    const income = await project({ scenario: { categoryPct: { [category("Salary")]: 10 } } });
    expect(income.status).toBe(422);
    expect(income.body.error.code).toBe("unknown_category");
    expect((await project({ accountId: randomUUID() })).status).toBe(404);
  });

  test("recurring items are applied on their due dates and not counted twice", async () => {
    const created = await post(owner, "/api/recurring", {
      accountId,
      label: "Gym membership",
      amountMinor: "-50000",
      cadence: "monthly",
      startsOn: "2026-12-05",
      categoryId: category("Health"),
    });
    expect(created.status()).toBe(201);
    const item = await created.json();

    const list = await (await owner.api.get(`/api/recurring?accountId=${accountId}`)).json();
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ label: "Gym membership", amountMinor: "-50000" });

    const { body } = await project({});
    expect(body.result.scheduled).toEqual([
      { date: "2026-12-05", itemId: item.id, label: "Gym membership", amountMinor: "-50000" },
    ]);
    const day = body.result.series.find((p: { date: string }) => p.date === "2026-12-05");
    expect(day.scheduledMinor).toBe("-50000");
    // Not active in August to October, so the observed months are unchanged.
    expect(body.result.baselineMonthlyMinor).toBe("500000");

    const bad = await post(owner, "/api/recurring", {
      accountId,
      label: "",
      amountMinor: "0",
      cadence: "yearly",
      startsOn: "2026-12-05",
      endsOn: "2026-12-01",
    });
    expect(bad.status()).toBe(400);

    const headers = { "x-csrf-token": owner.csrf };
    expect((await owner.api.delete(`/api/recurring/${item.id}`, { headers })).status()).toBe(204);
    expect((await owner.api.delete(`/api/recurring/${item.id}`, { headers })).status()).toBe(404);
    expect((await owner.api.delete(`/api/recurring/not-a-uuid`, { headers })).status()).toBe(404);
  });

  test("a saved run keeps its assumptions next to its numbers", async () => {
    const { status, body } = await project({ horizonDays: 90, save: true });
    expect(status).toBe(201);
    expect(body.savedRun).toEqual({ id: expect.any(String), createdAt: expect.any(String) });
    const [run] = await ownerQuery<{
      horizon_days: number;
      as_of_date: Date;
      assumptions: number;
      points: number;
    }>(
      `SELECT horizon_days, as_of_date,
              jsonb_array_length(assumptions_json->'assumptions') AS assumptions,
              jsonb_array_length(results_json->'series') AS points
         FROM forecast_run WHERE id = $1`,
      [body.savedRun.id],
    );
    expect(run).toMatchObject({ horizon_days: 90, assumptions: 4, points: 90 });
    const [event] = await ownerQuery<{ action: string; metadata: unknown }>(
      `SELECT action, metadata FROM audit_event WHERE resource_id = $1`,
      [body.savedRun.id],
    );
    expect(event).toEqual({ action: "forecast.saved", metadata: { horizonDays: 90 } });
  });
});

test.describe("forecasts and the demo (VA-N02)", () => {
  test("the demo can project its own data but cannot save or schedule", async () => {
    const demo = await demoClient();
    const [{ id: demoAccount }] = (await demoQuery<{ id: string }>(
      `SELECT id FROM account ORDER BY created_at LIMIT 1`,
    )) as [{ id: string }];
    const computed = await post(demo, "/api/forecasts", {
      accountId: demoAccount,
      horizonDays: 30,
    });
    expect(computed.status()).toBe(200);
    expect((await computed.json()).result.kind).toBe("forecast");

    expect(
      (
        await post(demo, "/api/forecasts", { accountId: demoAccount, horizonDays: 30, save: true })
      ).status(),
    ).toBe(403);
    expect(
      (
        await post(demo, "/api/recurring", {
          accountId: demoAccount,
          label: "Test",
          amountMinor: "-100",
          cadence: "monthly",
          startsOn: "2026-12-01",
        })
      ).status(),
    ).toBe(403);
    // The owner's account does not exist in the demo.
    expect((await post(demo, "/api/forecasts", { accountId, horizonDays: 30 })).status()).toBe(404);
  });
});
