import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { TEST_OWNER } from "./fixtures";

/** Signs the page's browser context in as the test owner, creating the profile on first use. */
export async function signIn(page: Page) {
  let response = await page.request.post("/api/auth/setup", { data: TEST_OWNER });
  if (response.status() === 409) {
    response = await page.request.post("/api/auth/sign-in", {
      data: { email: TEST_OWNER.email, password: TEST_OWNER.password },
    });
  }
  expect(response.ok()).toBe(true);
}

/** Presses Tab until the focused element has the given accessible name. */
export async function tabTo(page: Page, name: string | RegExp) {
  const seen: string[] = [];
  for (let i = 0; i < 80; i += 1) {
    await page.keyboard.press("Tab");
    // Read the focused element directly: focus can sit on the body between widgets.
    const label = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return "";
      return (el.getAttribute("aria-label") ?? el.innerText ?? "").replace(/\s+/g, " ").trim();
    });
    seen.push(label.slice(0, 40));
    if (typeof name === "string" ? label === name : name.test(label)) return;
  }
  throw new Error(`could not reach "${String(name)}" with the keyboard; seen: ${seen.join(" | ")}`);
}

export async function expectNoSeriousA11yViolations(page: Page) {
  // Scan the settled screen: a drawer or dialog fading in is briefly translucent, and axe
  // would measure contrast mid-fade on a slow machine. Endless animations are not awaited.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(serious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
}
