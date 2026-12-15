import { expect, test } from "@playwright/test";
import { ownerQuery, resetOwnerDb } from "../helpers/db";
import { TEST_OWNER } from "../helpers/fixtures";
import { importCsv } from "../helpers/imports";
import { demoClient, ownerClient, type Client } from "../helpers/session";

test.describe.configure({ mode: "serial" });

let owner: Client;
const MARKER = "OWNER ONLY MARKER SHOP";

test.beforeAll(async () => {
  await resetOwnerDb();
  owner = await ownerClient();
  const [account] = await ownerQuery<{ id: string }>(`SELECT id FROM account LIMIT 1`);
  await importCsv(
    owner,
    account!.id,
    [
      "Date,Description,Amount",
      "2026-11-03,SALARY ACME,25000.00",
      "2026-11-08,FRESHCO MARKET,-412.35",
      `2026-11-09,${MARKER},-10.00`,
      '2026-11-10,"=HYPERLINK(""http://example.invalid"")",-1.00',
      "2026-11-11,+CMD|' /C calc'!A0,-2.00",
    ].join("\n"),
  );
});

test.describe("export (VA-F08)", () => {
  test("JSON holds the owner's data and nothing used only to protect it", async () => {
    const response = await owner.api.get("/api/export?format=json");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("application/json");
    expect(response.headers()["content-disposition"]).toMatch(
      /^attachment; filename="vantage-export-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    expect(response.headers()["cache-control"]).toBe("no-store");
    const text = await response.text();
    const data = JSON.parse(text);
    expect(data).toMatchObject({ format: "vantage-export", version: 1, synthetic: false });
    expect(data.owner.email).toBe(TEST_OWNER.email);
    expect(data.transactions).toHaveLength(5);
    const groceries = data.transactions.find(
      (t: { description: string }) => t.description === "FRESHCO MARKET",
    );
    expect(groceries).toMatchObject({ postedOn: "2026-11-08", amountMinor: "-41235" });
    expect(groceries.splits).toEqual([{ categoryId: null, amountMinor: "-41235", note: null }]);
    expect(data.categories.length).toBeGreaterThan(0);
    expect(data.imports).toHaveLength(1);
    for (const secret of [
      "passwordHash",
      "password_hash",
      "tokenHash",
      "fingerprint",
      "csrf",
      "idempotencyKey",
      "$argon2",
    ]) {
      expect(text).not.toContain(secret);
    }
    const [event] = await ownerQuery<{ metadata: unknown }>(
      `SELECT metadata FROM audit_event WHERE action = 'data.exported'`,
    );
    expect(event!.metadata).toEqual({ format: "json" });
  });

  test("CSV is safe to open in a spreadsheet and keeps amounts numeric", async () => {
    const response = await owner.api.get("/api/export?format=csv");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/csv");
    const lines = (await response.text()).trimEnd().split("\r\n");
    expect(lines[0]).toBe(
      "date,account,currency,description,amount,split,split_amount,category,category_type,note,transaction_id",
    );
    expect(lines).toHaveLength(6);
    const groceries = lines.find((l) => l.includes("FRESHCO MARKET"))!;
    expect(groceries).toContain(",-412.35,1 of 1,-412.35,Uncategorised,");
    const formula = lines.find((l) => l.includes("HYPERLINK"))!;
    expect(formula).toContain(`"'=HYPERLINK(""http://example.invalid"")"`);
    const command = lines.find((l) => l.includes("calc"))!;
    expect(command).toContain("'+CMD|' /C calc'!A0");
  });

  test("only the two formats are accepted, and only when signed in", async ({ request }) => {
    expect((await owner.api.get("/api/export?format=xlsx")).status()).toBe(400);
    expect((await owner.api.get("/api/export")).status()).toBe(400);
    expect((await request.get("/api/export?format=json")).status()).toBe(401);
  });

  test("the demo exports its own synthetic data, never the owner's (VA-N02)", async () => {
    const demo = await demoClient();
    const response = await demo.api.get("/api/export?format=json");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-disposition"]).toContain("vantage-demo-export-");
    const text = await response.text();
    expect(JSON.parse(text).synthetic).toBe(true);
    expect(text).not.toContain(MARKER);
    expect(text).not.toContain(TEST_OWNER.email);
    const csv = await (await demo.api.get("/api/export?format=csv")).text();
    expect(csv).not.toContain(MARKER);
  });
});

test.describe("account deletion (VA-F08)", () => {
  function remove(client: Client, data: unknown) {
    return client.api.delete("/api/account", { headers: { "x-csrf-token": client.csrf }, data });
  }

  test("needs the typed phrase and the password, and the demo cannot use it", async () => {
    const phrase = await remove(owner, { confirmation: "delete", password: TEST_OWNER.password });
    expect(phrase.status()).toBe(422);
    expect((await phrase.json()).error.code).toBe("confirmation_mismatch");

    const password = await remove(owner, {
      confirmation: "delete my data",
      password: "wrong password!",
    });
    expect(password.status()).toBe(401);
    expect((await password.json()).error.code).toBe("invalid_password");
    expect((await ownerQuery(`SELECT 1 FROM "user"`)).length).toBe(1);

    const demo = await demoClient();
    expect((await remove(demo, { confirmation: "delete my data", password: "x" })).status()).toBe(
      403,
    );
    expect((await remove(owner, { confirmation: "delete my data" })).status()).toBe(400);
  });

  test("removes everything and reports what was removed", async () => {
    const response = await remove(owner, {
      confirmation: "Delete my data ",
      password: TEST_OWNER.password,
    });
    expect(response.status()).toBe(200);
    const { deleted } = await response.json();
    expect(deleted).toMatchObject({ accounts: 1, transactions: 5, importRecords: 1 });
    expect(deleted.categories).toBeGreaterThan(0);

    for (const table of [
      "user",
      "account",
      "transaction",
      "transaction_split",
      "import_batch",
      "category",
      "budget",
      "categorisation_rule",
      "recurring_item",
      "forecast_run",
      "session",
    ]) {
      expect(await ownerQuery(`SELECT 1 FROM "${table}"`), table).toHaveLength(0);
    }
    const events = await ownerQuery<{
      action: string;
      user_id: string | null;
      metadata: { transactions: number };
    }>(`SELECT action, user_id, metadata FROM audit_event`);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: "owner.deleted", user_id: null });
    expect(events[0]!.metadata.transactions).toBe(5);
    expect(JSON.stringify(events)).not.toContain(TEST_OWNER.email);

    // The old session is gone, and the app is ready for a new first run.
    expect((await owner.api.get("/api/transactions")).status()).toBe(401);
    owner = await ownerClient();
    expect((await ownerQuery(`SELECT 1 FROM "user"`)).length).toBe(1);
  });
});
