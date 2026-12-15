import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { ownerQuery, resetOwnerDb } from "../helpers/db";
import { importCsv } from "../helpers/imports";
import { ownerClient, type Client } from "../helpers/session";
import { expectNoSeriousA11yViolations, signIn, tabTo } from "../helpers/ui";

test.describe.configure({ mode: "serial" });

let owner: Client;
let groceries: string;

async function post(path: string, data: unknown, headers: Record<string, string> = {}) {
  const response = await owner.api.post(path, {
    data,
    headers: { "x-csrf-token": owner.csrf, ...headers },
  });
  expect(response.ok(), `${path}: ${response.status()}`).toBe(true);
  return response;
}

test.beforeAll(async () => {
  await resetOwnerDb();
  owner = await ownerClient();
});

test("an empty overview points to the import", async ({ page }) => {
  await signIn(page);
  await page.goto("/overview?month=2026-12");
  await expect(
    page.getByRole("heading", { name: "Import a statement to get started" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Import a CSV statement" })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test("the overview shows the month, its trend and what needs attention (VA-F06)", async ({
  page,
}) => {
  const [account] = await ownerQuery<{ id: string }>(`SELECT id FROM account LIMIT 1`);
  await importCsv(
    owner,
    account!.id,
    [
      "Date,Description,Amount",
      "2026-11-01,SALARY ACME,20000.00",
      "2026-11-05,FRESHCO MARKET,-300.00",
      "2026-12-01,SALARY ACME,20000.00",
      "2026-12-03,FRESHCO MARKET,-450.00",
      "2026-12-04,CORNER CAFE,-80.00",
    ].join("\n"),
  );
  [{ id: groceries }] = (await ownerQuery<{ id: string }>(
    `SELECT id FROM category WHERE name = 'Groceries'`,
  )) as [{ id: string }];
  await post("/api/rules", {
    name: "FreshCo",
    categoryId: groceries,
    matcher: { field: "description", operator: "contains", value: "freshco", direction: "debit" },
  });
  await post("/api/rules/apply", {});
  // Last month had a groceries budget, so this month can start from it.
  await owner.api.put(`/api/budgets/${randomUUID()}`, {
    data: { categoryId: groceries, month: "2026-11", limitMinor: "50000" },
    headers: { "x-csrf-token": owner.csrf },
  });

  await signIn(page);
  await page.goto("/overview?month=2026-12");
  const hero = page.getByRole("region", { name: "Net cash flow, December 2026" });
  await expect(hero).toContainText("R 19 470,00");
  await expect(hero).toContainText("R 230,00 worse than November 2026");
  await expect(hero).toContainText("Includes transactions up to 04 Dec 2026.");

  // The chart's numbers are always available as a table.
  const trend = page.getByRole("figure", { name: "Money in and out" });
  await trend.getByRole("button", { name: "Show table" }).click();
  const table = trend.getByRole("table");
  await expect(table.getByRole("columnheader", { name: "Money in (ZAR)" })).toBeVisible();
  await expect(table.getByRole("row", { name: /December 2026/ })).toContainText("R 530,00");
  await expect(table.getByRole("row", { name: /July 2026/ })).toContainText("No data");

  const ranking = page.getByRole("region", { name: "Spending by category" });
  await expect(ranking.locator("tbody tr").first()).toContainText("Groceries");
  await expect(ranking).toContainText("Review 2 uncategorised");

  const attention = page.getByRole("region", { name: "Needs attention" });
  await expect(attention).toContainText("2 transactions this month have no category");
  await expectNoSeriousA11yViolations(page);
});

test("budgets are copied, set, changed and removed with the keyboard (VA-F05)", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/budgets?month=2026-12");
  await expect(page.getByText("No budgets for December 2026 yet.")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.getByRole("button", { name: "Copy last month’s budgets" }).click();
  await expect(page.getByText("Copied 1 budget").first()).toBeVisible();
  const groceriesRow = page.getByRole("row", { name: /Groceries/ });
  await expect(groceriesRow.getByRole("meter")).toHaveAttribute(
    "aria-valuetext",
    "90% used, close to the limit",
  );
  await expect(page.getByRole("button", { name: "Copy last month’s budgets" })).toBeHidden();

  // Set a budget from the keyboard alone.
  await tabTo(page, "Set budget for Eating out");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Set the Eating out budget" });
  await expect(dialog.getByRole("textbox", { name: /Monthly limit/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByText("Enter a monthly limit")).toBeVisible();
  await page.keyboard.type("50,00");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  const eatingOut = page.getByRole("row", { name: /Eating out/ });
  await expect(eatingOut).toContainText("R 50,00");
  await expect(eatingOut.getByRole("meter")).toHaveAttribute("aria-valuetext", "0% used, on track");

  // Lowering the groceries limit below spending puts it over budget.
  await groceriesRow.getByRole("button", { name: "Change Groceries budget" }).click();
  const change = page.getByRole("dialog", { name: "Change the Groceries budget" });
  await expect(change.getByRole("textbox", { name: /Monthly limit/ })).toHaveValue("500,00");
  await change.getByRole("textbox", { name: /Monthly limit/ }).fill("400");
  await expectNoSeriousA11yViolations(page);
  await change.getByRole("button", { name: "Save budget" }).click();
  await expect(change).toBeHidden();
  await expect(groceriesRow).toContainText("R 50,00 over");
  await expect(groceriesRow.getByRole("meter")).toHaveAttribute(
    "aria-valuetext",
    "113% used, over budget",
  );
  // R 400,00 + R 50,00 budgeted against R 450,00 spent leaves nothing over all.
  await expect(page.locator("dl.summary-strip")).toContainText("Left to spendR 0,00");

  await page.goto("/overview?month=2026-12");
  await expect(page.getByRole("region", { name: "Needs attention" })).toContainText(
    "Groceries is over budget by R 50,00.",
  );

  await page.goto("/budgets?month=2026-12");
  await eatingOut.getByRole("button", { name: "Remove Eating out budget" }).click();
  const confirm = page.getByRole("dialog", { name: "Remove the Eating out budget?" });
  await page.keyboard.press("Escape");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Remove budget" }).click();
  await expect(confirm).toBeHidden();
  await expect(eatingOut).toContainText("No budget");
});

test("a budget changed elsewhere is not overwritten", async ({ page }) => {
  await signIn(page);
  await page.goto("/budgets?month=2026-12");
  await page.getByRole("button", { name: "Change Groceries budget" }).click();
  const dialog = page.getByRole("dialog", { name: "Change the Groceries budget" });
  await expect(dialog).toBeVisible();

  const [budget] = await ownerQuery<{ id: string; version: number }>(
    `SELECT id, version FROM budget WHERE year_month = '2026-12' AND category_id = $1`,
    [groceries],
  );
  const other = await owner.api.put(`/api/budgets/${budget!.id}`, {
    data: { categoryId: groceries, month: "2026-12", limitMinor: "60000" },
    headers: { "x-csrf-token": owner.csrf, "if-match": `"v${budget!.version}"` },
  });
  expect(other.status()).toBe(200);

  await dialog.getByRole("textbox", { name: /Monthly limit/ }).fill("1000");
  await dialog.getByRole("button", { name: "Save budget" }).click();
  await expect(dialog.getByRole("alert")).toContainText("changed somewhere else");
  await dialog.getByRole("button", { name: "Load the latest version" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("row", { name: /Groceries/ })).toContainText("R 600,00");
});
