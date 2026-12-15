import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ownerQuery, resetOwnerDb } from "../helpers/db";
import { TEST_OWNER } from "../helpers/fixtures";

test.describe.configure({ mode: "serial" });

const HUNDRED = join(process.cwd(), "fixtures", "csv", "synthetic-zar-100-rows.csv");

async function signIn(page: Page) {
  let response = await page.request.post("/api/auth/setup", { data: TEST_OWNER });
  if (response.status() === 409) {
    response = await page.request.post("/api/auth/sign-in", {
      data: { email: TEST_OWNER.email, password: TEST_OWNER.password },
    });
  }
  expect(response.ok()).toBe(true);
}

/** Presses Tab until the focused element has the given accessible name. */
async function tabTo(page: Page, name: string | RegExp) {
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");
    const label =
      (await focused.getAttribute("aria-label")) ?? (await focused.innerText().catch(() => ""));
    if (typeof name === "string" ? label.trim() === name : name.test(label.trim())) return;
  }
  throw new Error(`could not reach "${String(name)}" with the keyboard`);
}

async function expectNoSeriousA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(serious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
}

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
