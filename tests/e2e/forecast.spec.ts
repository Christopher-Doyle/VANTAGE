import { expect, test } from "@playwright/test";
import { ownerQuery, resetOwnerDb } from "../helpers/db";
import { importCsv } from "../helpers/imports";
import { ownerClient, type Client } from "../helpers/session";
import { expectNoSeriousA11yViolations, signIn } from "../helpers/ui";

test.describe.configure({ mode: "serial" });

let owner: Client;
let accountId: string;

test.beforeAll(async () => {
  await resetOwnerDb();
  owner = await ownerClient();
  [{ id: accountId }] = (await ownerQuery<{ id: string }>(
    `SELECT id FROM account ORDER BY created_at LIMIT 1`,
  )) as [{ id: string }];
});

test("too little history shows how much more is needed", async ({ page }) => {
  await importCsv(
    owner,
    accountId,
    "Date,Description,Amount\n2026-11-01,SALARY ACME,20000.00\n2026-11-20,FRESHCO MARKET,-1000.00\n",
  );
  await signIn(page);
  await page.goto("/forecast");
  await expect(
    page.getByRole("heading", { name: "A projection needs 30 days of history" }),
  ).toBeVisible();
  await expect(page.getByRole("meter", { name: "History imported" })).toHaveAttribute(
    "aria-valuetext",
    "20 of 30 days",
  );
  await expect(page.getByRole("link", { name: "Import an earlier statement" })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test("the projection responds to scenarios and can be saved (VA-F07)", async ({ page }) => {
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
  await signIn(page);
  await page.goto("/forecast");
  await expect(page.getByText("Projection, not a prediction").first()).toBeVisible();
  const summary = page.locator("dl.summary-strip");
  await expect(summary).toContainText("Balance on 20 Dec 2026");
  const before = await summary.locator("dd").first().innerText();

  const assumptions = page.getByRole("region", { name: "How this projection is made" });
  await expect(assumptions).toContainText("August 2026, September 2026, October 2026");
  await expect(assumptions.getByRole("row", { name: /September 2026/ })).toContainText(
    "R 3 000,00",
  );
  await expectNoSeriousA11yViolations(page);

  // Ten percent less money in, from the keyboard.
  const income = page.getByRole("slider", { name: "Money in" });
  await income.focus();
  for (let i = 0; i < 10; i += 1) await page.keyboard.press("ArrowLeft");
  await expect(income).toHaveAttribute("aria-valuetext", "Money in: 10% less");
  await expect(assumptions).toContainText("Scenario applied: income -10%");
  await expect(summary.locator("dd").first()).not.toHaveText(before);

  await page.getByRole("radio", { name: "90 days" }).check();
  await expect(summary).toContainText("Balance on 18 Feb 2027");

  const chart = page.getByRole("figure", { name: "Projected balance" });
  await chart.getByRole("button", { name: "Show table" }).click();
  await expect(chart.getByRole("row")).toHaveCount(92); // header, today and 90 days
  await expect(chart.getByRole("row", { name: /20 Nov 2026 \(today’s balance\)/ })).toBeVisible();

  await page.getByRole("button", { name: "Save this projection" }).click();
  await expect(page.getByText(/^Saved /)).toBeVisible();
  const [run] = await ownerQuery<{ horizon_days: number; scenario: unknown }>(
    `SELECT horizon_days, assumptions_json->'scenario' AS scenario FROM forecast_run`,
  );
  expect(run).toMatchObject({ horizon_days: 90, scenario: { incomePct: -10, expensesPct: 0 } });
});

test("recurring items are added and removed from the forecast screen", async ({ page }) => {
  await signIn(page);
  await page.goto("/forecast");
  const panel = page.getByRole("region", { name: "Recurring items" });
  await panel.getByRole("button", { name: "Add item" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a recurring item" });
  await expect(dialog.getByRole("textbox", { name: "Name" })).toBeFocused();
  await dialog.getByRole("button", { name: "Add item" }).click();
  await expect(dialog.getByText("Give the item a name")).toBeVisible();
  await expect(dialog.getByText("Enter an amount such as 450,00")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await dialog.getByRole("textbox", { name: "Name" }).fill("Gym membership");
  await dialog.getByRole("textbox", { name: /Amount/ }).fill("500,00");
  await dialog.getByLabel("First date").fill("2026-12-05");
  await dialog.getByRole("button", { name: "Add item" }).click();
  await expect(dialog).toBeHidden();
  await expect(panel).toContainText("Gym membership");
  await expect(panel).toContainText("Monthly from 05 Dec 2026");
  await expect(page.getByRole("region", { name: "How this projection is made" })).toContainText(
    "1 recurring item is applied on its due date",
  );

  await panel.getByRole("button", { name: "Remove Gym membership" }).click();
  const confirm = page.getByRole("dialog", { name: "Remove “Gym membership”?" });
  await page.keyboard.press("Escape");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Remove item" }).click();
  await expect(panel).toContainText("No recurring items.");
});

test("the demo projects its own data without saving (VA-N02)", async ({ page }) => {
  await page.goto("/demo");
  await page.goto("/forecast");
  await expect(
    page.getByText("This projection uses the synthetic demo’s own history."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Save this projection" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add item" })).toHaveCount(0);
  await expect(page.getByRole("figure", { name: "Projected balance" })).toContainText(
    "Synthetic data",
  );
  const spending = page.getByRole("slider", { name: "All spending" });
  await spending.focus();
  await page.keyboard.press("ArrowRight");
  await expect(spending).toHaveAttribute("aria-valuetext", "All spending: 1% more");
  await expectNoSeriousA11yViolations(page);

  await page.goto("/overview");
  const tile = page.getByRole("region", { name: "Forecast, next 30 days" });
  await expect(tile).toContainText("Projection, not a prediction");
  await expect(tile.getByRole("link", { name: "Open forecast" })).toBeVisible();
});
