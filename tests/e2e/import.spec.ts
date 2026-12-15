import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { ownerQuery, resetOwnerDb } from "../helpers/db";
import { expectNoSeriousA11yViolations, signIn, tabTo } from "../helpers/ui";

test.describe.configure({ mode: "serial" });

const HUNDRED = join(process.cwd(), "fixtures", "csv", "synthetic-zar-100-rows.csv");

test.beforeAll(async () => {
  await resetOwnerDb();
});

test("imports the 100-row statement with the keyboard only, exactly once (acceptance)", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/import");
  await expect(page.getByRole("heading", { name: "Choose file", level: 2 })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // A native file dialog cannot be driven; everything after choosing the file is keyboard only.
  await page.locator('input[type="file"]').setInputFiles(HUNDRED);
  await page.locator('input[type="file"]').focus();
  await tabTo(page, "Read file");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Map columns" })).toBeFocused();
  await expect(page.getByText("reads as 01 Oct 2026").first()).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await tabTo(page, "Preview rows");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Preview", exact: true })).toBeFocused();
  await expect(page.getByRole("table", { name: /Rows to import \(100\)/ })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await tabTo(page, "Continue");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Review duplicates" })).toBeFocused();
  await expect(page.getByText("No duplicates found.")).toBeVisible();
  await tabTo(page, "Continue");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Import", exact: true })).toBeFocused();
  await expectNoSeriousA11yViolations(page);
  await tabTo(page, "Import 100 transactions");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Import finished" })).toBeFocused();
  await expect(page.getByText(/Import complete\. 100 transactions added/)).toBeVisible();

  const [row] = await ownerQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "transaction"`);
  expect(row?.n).toBe("100");
});

test("a second import of the same statement finds only duplicates", async ({ page }) => {
  await signIn(page);
  await page.goto("/import");
  await page.locator('input[type="file"]').setInputFiles(HUNDRED);
  await page.getByRole("button", { name: "Read file" }).click();
  await page.getByRole("button", { name: "Preview rows" }).click();
  await expect(page.getByRole("heading", { name: "Preview", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Review duplicates" }).click();
  await expect(page.getByText(/100 rows look like money you may already have/)).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("button", { name: "Nothing to import" })).toBeDisabled();

  const [row] = await ownerQuery<{ n: string }>(`SELECT count(*)::text AS n FROM "transaction"`);
  expect(row?.n).toBe("100");
});
