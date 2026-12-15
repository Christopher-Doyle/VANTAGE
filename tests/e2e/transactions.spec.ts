import { expect, test } from "@playwright/test";
import { ownerQuery, resetOwnerDb } from "../helpers/db";
import { importCsv } from "../helpers/imports";
import { ownerClient } from "../helpers/session";
import { expectNoSeriousA11yViolations, signIn, tabTo } from "../helpers/ui";

test.describe.configure({ mode: "serial" });

const STATEMENT = [
  "Date,Description,Amount",
  "2026-11-03,SALARY KESTREL LOGISTICS,25000.00",
  "2026-11-18,HARDWARE STORE TOOLS,-100.00",
  "2026-11-21,FRESHCO MARKET PURCHASE,-412.35",
].join("\n");

test.beforeAll(async () => {
  await resetOwnerDb();
  const owner = await ownerClient();
  const [account] = await ownerQuery<{ id: string }>(`SELECT id FROM account LIMIT 1`);
  await importCsv(owner, account!.id, STATEMENT);
});

test("splits a R100 expense into R60 and R40 with the keyboard (acceptance)", async ({ page }) => {
  await signIn(page);
  await page.goto("/transactions?month=2026-11");
  await expect(page.getByRole("heading", { name: "Transactions", level: 1 })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: /HARDWARE STORE TOOLS/ })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.getByRole("searchbox", { name: "Search descriptions" }).focus();
  await tabTo(page, /^Categorise HARDWARE STORE TOOLS/);
  await page.keyboard.press("Enter");

  const drawer = page.getByRole("dialog", { name: "Categorise transaction" });
  await expect(drawer).toBeVisible();
  await drawer.getByRole("radio", { name: "Split across categories" }).focus();
  await page.keyboard.press("Space");
  await expect(drawer.getByRole("status")).toHaveText(/R\s?100,00 left to allocate/);

  await drawer
    .getByRole("combobox", { name: "Split 1 Category" })
    .selectOption({ label: "Groceries" });
  await drawer.getByRole("textbox", { name: "Split 1 Amount (ZAR)" }).fill("60");
  await drawer
    .getByRole("combobox", { name: "Split 2 Category" })
    .selectOption({ label: "Utilities" });
  await drawer.getByRole("textbox", { name: "Split 2 Amount (ZAR)" }).fill("45");
  await expect(drawer.getByRole("status")).toHaveText(/Over by R\s?5,00/);
  await expect(drawer.getByRole("button", { name: "Save" })).toBeDisabled();

  await drawer.getByRole("textbox", { name: "Split 2 Amount (ZAR)" }).fill("40");
  await expect(drawer.getByRole("status")).toHaveText("Fully allocated");
  await expectNoSeriousA11yViolations(page);
  await drawer.getByRole("button", { name: "Save" }).focus();
  await page.keyboard.press("Enter");

  await expect(drawer).toBeHidden();
  // The toast text also appears in a screen-reader announcer, so take the visible copy.
  await expect(page.getByText("Split saved").first()).toBeVisible();
  const row = page.getByRole("row", { name: /HARDWARE STORE TOOLS/ });
  await expect(row).toContainText("Split");
  await expect(row).toContainText("Groceries, Utilities");
  await expect(row).toContainText("100,00");

  const splits = await ownerQuery<{ amount: string }>(
    `SELECT s.amount_minor::text AS amount FROM transaction_split s
       JOIN "transaction" t ON t.id = s.transaction_id
      WHERE t.description = 'HARDWARE STORE TOOLS' ORDER BY s.position`,
  );
  expect(splits.map((s) => s.amount)).toEqual(["-6000", "-4000"]);
});

test("shows a conflict instead of overwriting a newer edit", async ({ page }) => {
  await signIn(page);
  await page.goto("/transactions?month=2026-11");
  await page.getByRole("button", { name: /^Categorise FRESHCO MARKET PURCHASE/ }).click();
  const drawer = page.getByRole("dialog", { name: "Categorise transaction" });
  await expect(drawer).toBeVisible();

  // Another tab saves first.
  await ownerQuery(
    `UPDATE "transaction" SET version = version + 1 WHERE description = 'FRESHCO MARKET PURCHASE'`,
  );

  await drawer.getByRole("combobox", { name: "Category" }).selectOption({ label: "Groceries" });
  await drawer.getByRole("button", { name: "Save" }).click();
  await expect(drawer.getByRole("alert")).toContainText("changed since you opened it");
  await drawer.getByRole("button", { name: "Load the latest version" }).click();
  await expect(drawer.getByRole("alert")).toBeHidden();
  await drawer.getByRole("combobox", { name: "Category" }).selectOption({ label: "Groceries" });
  await drawer.getByRole("button", { name: "Save" }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole("row", { name: /FRESHCO MARKET PURCHASE/ })).toContainText(
    "Groceries",
  );
});

test("filters the ledger and keeps every column on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/transactions?month=2026-11");
  await page.getByRole("radio", { name: "Money in" }).check();
  const table = page.getByRole("table", { name: /November 2026/ });
  await expect(table.getByRole("rowheader")).toHaveCount(1);
  await expect(table.getByRole("rowheader")).toHaveText("SALARY KESTREL LOGISTICS");
  // Every column stays available; the region scrolls sideways instead of hiding data.
  const region = page.getByRole("region", { name: /November 2026/ });
  await expect(region).toHaveAttribute("tabindex", "0");
  await expect(table.getByRole("columnheader", { name: "Amount (ZAR)" })).toBeAttached();
  await expectNoSeriousA11yViolations(page);
});
