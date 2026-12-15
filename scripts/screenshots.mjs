// Captures README screenshots from the synthetic demo only, never the owner's data.
// Needs the app running (npm run demo, or npm run dev) at APP_URL, default
// http://127.0.0.1:4310. Writes PNGs to docs/screenshots/.
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const base = process.env.APP_URL || "http://127.0.0.1:4310";
const out = "docs/screenshots";
mkdirSync(out, { recursive: true });

// The seeded demo ends mid-December 2026; November is its last complete month.
const MONTH = "2026-11";
const pages = [
  ["overview", `/overview?month=${MONTH}`],
  ["transactions", "/transactions"],
  ["budgets", "/budgets"],
  ["forecast", "/forecast"],
  ["settings", "/settings"],
];
const shots = [
  ...pages.map(([name, path]) => ({ name: `${name}-dark`, path, theme: "dark", w: 1440, h: 900 })),
  { name: "overview-light", path: `/overview?month=${MONTH}`, theme: "light", w: 1440, h: 900 },
  { name: "forecast-light", path: "/forecast", theme: "light", w: 1440, h: 900 },
  { name: "overview-mobile", path: `/overview?month=${MONTH}`, theme: "dark", w: 390, h: 844 },
];

const browser = await chromium.launch();
try {
  for (const shot of shots) {
    const context = await browser.newContext({
      viewport: { width: shot.w, height: shot.h },
      deviceScaleFactor: shot.w < 768 ? 2 : 1,
      reducedMotion: "reduce",
    });
    await context.addCookies([{ name: "vantage-theme", value: shot.theme, url: base }]);
    const page = await context.newPage();
    const entry = await page.goto(`${base}/demo`, { waitUntil: "networkidle" });
    if (!entry?.ok()) throw new Error(`Could not open the demo at ${base}/demo`);
    await page.goto(`${base}${shot.path}`, { waitUntil: "networkidle" });
    if (!(await page.getByText("Synthetic demo data").first().isVisible())) {
      throw new Error("The demo badge is not visible; refusing to capture non-demo data.");
    }
    // Charts draw after hydration; wait for any chart surface to finish rendering.
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}/${shot.name}.png` });
    console.log(`${out}/${shot.name}.png`);
    await context.close();
  }
} finally {
  await browser.close();
}
