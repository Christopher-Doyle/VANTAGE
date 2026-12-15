import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import { expect, test } from "@playwright/test";
import { ownerQuery, resetOwnerDb } from "../helpers/db";
import { ownerClient } from "../helpers/session";

/**
 * Local performance benchmark (npm run benchmark). Imports a deterministic synthetic
 * statement of ROWS transactions through the real API, then times the read endpoints
 * against that ledger on the production build. Results go to benchmark-results/.
 */

const ROWS = 10_000;
const RUNS = 30;
const WARMUP = 3;

test.setTimeout(15 * 60_000);

type Result = { name: string; runs: number; p50: number; p95: number; max: number; bytes?: number };

function percentile(sorted: number[], p: number): number {
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)]!;
}

function summarise(name: string, samples: number[], bytes?: number): Result {
  const sorted = [...samples].sort((a, b) => a - b);
  const round = (n: number) => Math.round(n * 10) / 10;
  return {
    name,
    runs: samples.length,
    p50: round(percentile(sorted, 50)),
    p95: round(percentile(sorted, 95)),
    max: round(sorted[sorted.length - 1]!),
    ...(bytes === undefined ? {} : { bytes }),
  };
}

/** A small seeded generator, so every run imports exactly the same statement. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MERCHANTS = [
  "FRESHCO MARKET",
  "BAOBAB GROCER",
  "CORNER SPAZA",
  "MERIDIAN FUELS",
  "KAROO PETROLEUM",
  "EASTVALE MUNICIPAL",
  "SKYLINK MOBILE",
  "PAGEFOLD BOOKS",
  "HILLTOP PHARMACY",
  "RIVERSIDE CAFE",
];

/** Fabricated statement: two salaries and rent a month, everything else card spending. */
function syntheticStatement(rows: number): string {
  const random = mulberry32(20261215);
  const lines = ["Date,Description,Amount,Reference"];
  const start = Date.UTC(2024, 0, 1);
  const days = 730;
  for (let i = 0; i < rows; i += 1) {
    const day = Math.floor((i / rows) * days);
    const date = new Date(start + day * 86_400_000).toISOString().slice(0, 10);
    const dom = Number(date.slice(8, 10));
    let description: string;
    let cents: number;
    if (dom === 25 && i % 14 === 0) {
      description = "SALARY ACME";
      cents = 3_250_000;
    } else if (dom === 1 && i % 14 === 0) {
      description = "WILLOWBROOK RENT";
      cents = -950_000;
    } else {
      description = MERCHANTS[Math.floor(random() * MERCHANTS.length)]!;
      cents = -Math.round(1_500 + random() * 120_000);
    }
    lines.push(`${date},${description} ${i % 97},${(cents / 100).toFixed(2)},REF${i}`);
  }
  return lines.join("\n") + "\n";
}

async function time(
  request: () => Promise<{ status(): number; body(): Promise<Buffer> }>,
  runs = RUNS,
  warmup = WARMUP,
) {
  const samples: number[] = [];
  let bytes = 0;
  for (let i = 0; i < warmup + runs; i += 1) {
    const started = performance.now();
    const response = await request();
    const body = await response.body();
    const elapsed = performance.now() - started;
    expect(response.status(), "benchmark request failed").toBeLessThan(300);
    if (i >= warmup) samples.push(elapsed);
    bytes = body.byteLength;
  }
  return { samples, bytes };
}

test("benchmark", async () => {
  await resetOwnerDb();
  const owner = await ownerClient();
  const [account] = await ownerQuery<{ id: string }>(`SELECT id FROM account LIMIT 1`);
  const accountId = account!.id;
  const csv = syntheticStatement(ROWS);
  const file = { name: "benchmark.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") };
  const results: Result[] = [];

  // Import: preview several times (read-only), then one timed commit.
  let mapping: unknown;
  const previews: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    const started = performance.now();
    const preview = await owner.api.post("/api/import/preview", {
      headers: { "x-csrf-token": owner.csrf },
      multipart: { file, accountId },
    });
    expect(preview.status()).toBe(200);
    mapping = ((await preview.json()) as { mapping: unknown }).mapping;
    if (i > 0) previews.push(performance.now() - started);
  }
  results.push(summarise(`Import preview, ${ROWS.toLocaleString("en-ZA")} rows`, previews));

  const commitStarted = performance.now();
  const commit = await owner.api.post("/api/import/commit", {
    headers: { "x-csrf-token": owner.csrf },
    multipart: { file, accountId, mapping: JSON.stringify(mapping), idempotencyKey: randomUUID() },
    timeout: 300_000,
  });
  const commitMs = performance.now() - commitStarted;
  expect(commit.status()).toBe(201);
  const { counts } = (await commit.json()) as { counts: { inserted: number } };
  results.push(
    summarise(`Import commit, ${counts.inserted.toLocaleString("en-ZA")} rows`, [commitMs]),
  );

  const month = "2025-11";
  const get = (url: string) => () => owner.api.get(url);
  const post = (url: string, data: unknown) => () =>
    owner.api.post(url, { headers: { "x-csrf-token": owner.csrf }, data });

  const cases: [string, () => Promise<{ status(): number; body(): Promise<Buffer> }>, number?][] = [
    ["Month summary with 6-month trend", get(`/api/summary?month=${month}`)],
    ["Transactions, first page of 50", get(`/api/transactions?accountId=${accountId}`)],
    ["Transactions, month filter", get(`/api/transactions?accountId=${accountId}&month=${month}`)],
    ["Transactions, text search", get(`/api/transactions?accountId=${accountId}&q=pharmacy`)],
    ["Budgets for a month", get(`/api/budgets?month=${month}`)],
    ["Forecast, 90 days", post("/api/forecasts", { accountId, horizonDays: 90 })],
    ["Overview page (server render)", get(`/overview?month=${month}`)],
    ["Transactions page (server render)", get(`/transactions?month=${month}`)],
    ["Export, everything as JSON", get("/api/export?format=json"), 5],
    ["Export, transactions as CSV", get("/api/export?format=csv"), 5],
  ];
  for (const [name, request, runs] of cases) {
    const { samples, bytes } = await time(request, runs ?? RUNS, runs ? 1 : WARMUP);
    results.push(summarise(name, samples, bytes));
  }

  const [pg] = await ownerQuery<{ version: string }>(`SELECT version()`);
  const report = {
    ranAt: new Date().toISOString(),
    rows: ROWS,
    runsPerCase: RUNS,
    machine: {
      cpu: os.cpus()[0]?.model.trim(),
      logicalCores: os.cpus().length,
      memoryGiB: Math.round(os.totalmem() / 1024 ** 3),
      os: `${os.type()} ${os.release()} ${os.arch()}`,
      node: process.version,
      postgres: pg!.version.split(",")[0],
    },
    results,
  };
  await mkdir("benchmark-results", { recursive: true });
  await writeFile("benchmark-results/latest.json", JSON.stringify(report, null, 2) + "\n");

  const table = [
    "| Case | Runs | p50 ms | p95 ms | Max ms |",
    "| --- | ---: | ---: | ---: | ---: |",
    ...results.map((r) => `| ${r.name} | ${r.runs} | ${r.p50} | ${r.p95} | ${r.max} |`),
  ].join("\n");
  console.log(`\n${JSON.stringify(report.machine)}\n${table}\n`);
});
