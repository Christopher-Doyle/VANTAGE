import { expect, test, type Page } from "@playwright/test";
import { resetOwnerDb } from "../helpers/db";
import { BASE_URL } from "../helpers/fixtures";
import { ownerClient } from "../helpers/session";
import { expectNoSeriousA11yViolations, signIn } from "../helpers/ui";

test.describe.configure({ mode: "serial" });

const SCREENS = [
  ["/overview", "Overview"],
  ["/transactions", "Transactions"],
  ["/import", "Import"],
  ["/budgets", "Budgets"],
  ["/forecast", "Forecast"],
  ["/settings", "Settings & privacy"],
] as const;

async function setTheme(page: Page, theme: "dark" | "light") {
  await page.context().addCookies([{ name: "vantage-theme", value: theme, url: BASE_URL }]);
}

test("public screens have no serious accessibility issues", async ({ page }) => {
  await resetOwnerDb();
  for (const theme of ["dark", "light"] as const) {
    await setTheme(page, theme);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.goto("/setup");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  }
  const owner = await ownerClient();
  await owner.api.dispose();
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: "Open your ledger" })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  for (const theme of ["dark", "light"] as const) {
    test(`demo walkthrough, ${viewport.name}, ${theme}: every screen labelled synthetic and accessible (VA-N02)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await setTheme(page, theme);
      await page.goto("/demo");
      await expect(page).toHaveURL(/\/overview$/);
      for (const [path, heading] of SCREENS) {
        await page.goto(path);
        await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
        await expect(
          page.getByRole("status").filter({ hasText: "Synthetic demo data" }),
        ).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expectNoSeriousA11yViolations(page);
      }
      if (viewport.name === "phone") {
        // The sidebar becomes a drawer on a phone.
        await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
        await page.getByRole("button", { name: "Open navigation" }).click();
        const drawer = page.getByRole("dialog");
        await expect(drawer.getByRole("link", { name: "Budgets" })).toBeVisible();
        await expectNoSeriousA11yViolations(page);
        await drawer.getByRole("link", { name: "Budgets" }).click();
        await expect(page.getByRole("heading", { name: "Budgets", level: 1 })).toBeVisible();
      }
    });
  }
}

test("following a demo link while signed in asks first (VA-N02)", async ({ page }) => {
  await signIn(page);
  await page.goto("/demo");
  await expect(page).toHaveURL(/\/switch-to-demo$/);
  await expect(page.getByRole("heading", { name: "Open the synthetic demo?" })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("link", { name: "Stay signed in" }).click();
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();
  await expect(page.getByText("Synthetic demo data")).toHaveCount(0);

  await page.goto("/demo");
  await page.getByRole("button", { name: "Sign out and open the demo" }).click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole("status").filter({ hasText: "Synthetic demo data" })).toBeVisible();
});
