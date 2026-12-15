// Regenerates fixtures/csv/synthetic-zar-100-rows.csv deterministically.
// Every merchant and amount is fabricated; no row describes a real person or account.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(100);
const merchants = [
  ["CARD PURCHASE BAOBAB GROCER", 8_000, 95_000],
  ["CARD PURCHASE MERIDIAN FUELS", 40_000, 120_000],
  ["DEBIT ORDER EASTVALE MUNICIPAL", 90_000, 210_000],
  ["CARD PURCHASE HARBOUR PHARMACY", 4_500, 38_000],
  ["CARD PURCHASE TABLE MOUNTAIN COFFEE", 2_800, 9_500],
  ["DEBIT ORDER SKYLINK DATA", 29_900, 29_900],
  ["CARD PURCHASE SPAZA CORNER", 1_500, 12_000],
];
const rows = [["Date", "Description", "Amount", "Balance"]];
let balance = 1_250_000;
const start = Date.UTC(2026, 9, 1); // 1 October 2026
for (let i = 0; i < 100; i += 1) {
  const day = Math.floor((i * 61) / 100);
  const date = new Date(start + day * 86_400_000).toISOString().slice(0, 10);
  let description;
  let amount;
  if (i === 20 || i === 70) {
    description = "SALARY KESTREL LOGISTICS";
    amount = 3_450_000;
  } else {
    const [name, min, max] = merchants[Math.floor(random() * merchants.length)];
    description = name;
    amount = -(min + Math.floor(random() * (max - min + 1)));
  }
  balance += amount;
  const fmt = (v) =>
    `${v < 0 ? "-" : ""}${Math.floor(Math.abs(v) / 100)}.${String(Math.abs(v) % 100).padStart(2, "0")}`;
  rows.push([date, `${description} ${String(1000 + i)}`, fmt(amount), fmt(balance)]);
}
const out = fileURLToPath(new URL("../fixtures/csv/synthetic-zar-100-rows.csv", import.meta.url));
writeFileSync(out, rows.map((r) => r.join(",")).join("\n") + "\n");
console.log(`wrote ${rows.length - 1} rows to ${out}`);
