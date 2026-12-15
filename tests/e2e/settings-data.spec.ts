import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { ownerQuery, resetOwnerDb } from "../helpers/db";
import { TEST_OWNER } from "../helpers/fixtures";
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
    "Date,Description,Amount\n2026-11-03,SALARY ACME,25000.00\n2026-11-08,FRESHCO MARKET,-412.35\n",
  );
});

test("the owner downloads their data from settings (VA-F08)", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await expect(page.getByRole("row", { name: /Everyday account/ })).toContainText("2");
  await expectNoSeriousA11yViolations(page);

  const [json] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download everything (JSON)" }).click(),
  ]);
  expect(json.suggestedFilename()).toMatch(/^vantage-export-\d{4}-\d{2}-\d{2}\.json$/);
  const data = JSON.parse(await readFile((await json.path())!, "utf8"));
  expect(data.transactions).toHaveLength(2);

  const [csv] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download transactions (CSV)" }).click(),
  ]);
  expect(csv.suggestedFilename()).toMatch(/\.csv$/);
  expect(await readFile((await csv.path())!, "utf8")).toContain("FRESHCO MARKET,-412.35");
});

test("deleting everything needs the phrase and password, then shows what went", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete everything…" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete everything?" });
  await expect(dialog).toContainText("2 transactions and their splits");
  await expect(dialog).toContainText("your sign-in details");
  const confirm = dialog.getByRole("button", { name: "Delete everything" });
  await expect(confirm).toBeDisabled();
  await expectNoSeriousA11yViolations(page);

  // Escape does not dismiss a destructive dialog.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();

  const phrase = dialog.getByRole("textbox", { name: "Type “delete my data” to confirm" });
  await expect(phrase).toBeFocused();
  await phrase.fill("delete my data");
  await expect(confirm).toBeEnabled();
  await dialog.getByLabel("Your password").fill("not the password");
  await confirm.click();
  await expect(dialog.getByText("That password is not correct")).toBeVisible();
  expect(await ownerQuery(`SELECT 1 FROM "transaction"`)).toHaveLength(2);

  await dialog.getByLabel("Your password").fill(TEST_OWNER.password);
  await confirm.click();
  const summary = page.getByRole("status").filter({ hasText: "Everything has been deleted" });
  await expect(summary).toContainText("2 transactions and their splits");
  await expect(summary).toContainText("1 account");
  expect(await ownerQuery(`SELECT 1 FROM "user"`)).toHaveLength(0);

  await page.getByRole("link", { name: "Set up Vantage again" }).click();
  await expect(page).toHaveURL(/\/setup/);
});
