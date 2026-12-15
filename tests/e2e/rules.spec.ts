import { expect, test } from "@playwright/test";
import { ownerQuery, resetOwnerDb } from "../helpers/db";
import { importCsv } from "../helpers/imports";
import { ownerClient } from "../helpers/session";
import { expectNoSeriousA11yViolations, signIn } from "../helpers/ui";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await resetOwnerDb();
  const owner = await ownerClient();
  const [account] = await ownerQuery<{ id: string }>(`SELECT id FROM account LIMIT 1`);
  await importCsv(
    owner,
    account!.id,
    "Date,Description,Amount\n2026-11-02,HARDWARE STORE TOOLS,-100.00\n2026-11-04,CORNER STORE SNACKS,-35.50\n",
  );
});

test("adds, applies, reorders and deletes rules (VA-F09)", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "No rules yet" })).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // Validation is inline and names the field.
  await page.getByRole("button", { name: "Add rule" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a rule" });
  await dialog.getByRole("button", { name: "Add rule" }).click();
  await expect(dialog.getByText("Give the rule a name")).toBeVisible();
  await expect(dialog.getByText("Enter the text to look for")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await dialog.getByRole("textbox", { name: "Name" }).fill("Hardware");
  await dialog.getByRole("textbox", { name: "Text" }).fill("hardware");
  await dialog.getByRole("radio", { name: "Money out" }).check();
  await dialog
    .getByRole("combobox", { name: "Set category to" })
    .selectOption({ label: "Utilities" });
  await dialog.getByRole("textbox", { name: "Text" }).press("Enter");
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Add rule" }).click();
  await dialog.getByRole("textbox", { name: "Name" }).fill("Any store");
  await dialog.getByRole("textbox", { name: "Text" }).fill("store");
  await dialog
    .getByRole("combobox", { name: "Set category to" })
    .selectOption({ label: "Groceries" });
  await dialog.getByRole("button", { name: "Add rule" }).click();
  await expect(dialog).toBeHidden();

  const items = page.getByRole("list").filter({ hasText: "Any store" }).getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("Description contains “HARDWARE”, money out only");

  await page.getByRole("button", { name: "Apply to existing transactions" }).click();
  await expect(page.getByText(/Checked 2 transactions: 2 recategorised/)).toBeVisible();

  // Move "Any store" above "Hardware" with the keyboard; focus follows the rule.
  await page.getByRole("button", { name: "Move Any store up" }).focus();
  await page.keyboard.press("Enter");
  await expect(items.nth(0)).toContainText("Any store");
  await expect(page.getByRole("button", { name: "Move Any store down" })).toBeFocused();
  await page.getByRole("button", { name: "Apply to existing transactions" }).click();
  await expect(page.getByText(/1 recategorised/)).toBeVisible();
  const [hardware] = await ownerQuery<{ name: string }>(
    `SELECT c.name FROM transaction_split s JOIN "transaction" t ON t.id = s.transaction_id
       JOIN category c ON c.id = s.category_id WHERE t.description = 'HARDWARE STORE TOOLS'`,
  );
  expect(hardware!.name).toBe("Groceries");

  await page.getByRole("button", { name: "Delete Hardware" }).click();
  const confirm = page
    .getByRole("alertdialog")
    .or(page.getByRole("dialog", { name: "Delete “Hardware”?" }));
  await expect(confirm).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Delete rule" }).click();
  await expect(items).toHaveCount(1);
  await expectNoSeriousA11yViolations(page);
});

test("the demo shows its rules without editing controls", async ({ page }) => {
  await page.goto("/demo");
  await page.goto("/settings");
  await expect(page.getByText("Rules can’t be changed in the synthetic demo.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add rule" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Delete / })).toHaveCount(0);
  await expect(page.getByText("Salary payments")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});
