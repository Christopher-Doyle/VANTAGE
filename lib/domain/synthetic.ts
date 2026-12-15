/**
 * Deterministic synthetic dataset for the public demo and for tests.
 *
 * Everything here is invented: the household, employer, landlord and merchant names do
 * not refer to real organisations, and every amount comes from a seeded pseudo-random
 * generator. The same seed and anchor date always produce byte-identical output.
 */
import { addMonths, daysInMonth, type IsoDate, type YearMonth } from "./dates";
import { cleanDescription, transactionFingerprint } from "./fingerprint";
import type { Minor } from "./money";

export const DEFAULT_SEED = 20261215;
export const DEFAULT_ANCHOR: IsoDate = "2026-12-15";

/** Mulberry32: tiny, fast, deterministic 32-bit PRNG. Not for security. */
export function createRandom(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    /** Random amount in whole rand between min and max, plus random cents. */
    rand: (min: number, max: number): Minor =>
      BigInt(min + Math.floor(next() * (max - min + 1))) * 100n + BigInt(Math.floor(next() * 100)),
    uuid: () => {
      const hex = Array.from({ length: 32 }, () => Math.floor(next() * 16).toString(16));
      hex[12] = "4";
      hex[16] = ((Math.floor(next() * 4) & 0x3) | 0x8).toString(16);
      const h = hex.join("");
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    },
  };
}

export type SyntheticCategory = {
  id: string;
  name: string;
  type: "income" | "expense" | "transfer";
  colorIndex: number;
};
export type SyntheticAccount = {
  id: string;
  label: string;
  currencyCode: string;
  openingBalanceMinor: Minor;
};
export type SyntheticTransaction = {
  id: string;
  accountId: string;
  postedDate: IsoDate;
  amountMinor: Minor;
  description: string;
  cleanedDescription: string;
  fingerprint: string;
  splits: { id: string; categoryId: string | null; amountMinor: Minor; note: string | null }[];
  categorisedBy: "none" | "rule" | "manual";
};
export type SyntheticBudget = {
  id: string;
  categoryId: string;
  yearMonth: YearMonth;
  limitMinor: Minor;
};
export type SyntheticRule = {
  id: string;
  name: string;
  priority: number;
  matcher: { field: "description"; operator: "contains"; value: string };
  categoryId: string;
};
export type SyntheticRecurring = {
  id: string;
  accountId: string;
  categoryId: string;
  label: string;
  amountMinor: Minor;
  cadence: "monthly";
  startsOn: IsoDate;
};

export type SyntheticDataset = {
  user: { id: string; email: string };
  accounts: SyntheticAccount[];
  categories: SyntheticCategory[];
  transactions: SyntheticTransaction[];
  budgets: SyntheticBudget[];
  rules: SyntheticRule[];
  recurring: SyntheticRecurring[];
  batchId: string;
  months: YearMonth[];
};

const CATEGORY_DEFS = [
  ["Salary", "income"],
  ["Other income", "income"],
  ["Rent", "expense"],
  ["Groceries", "expense"],
  ["Fuel", "expense"],
  ["Utilities", "expense"],
  ["Data & airtime", "expense"],
  ["Transport", "expense"],
  ["Subscriptions", "expense"],
  ["Eating out", "expense"],
  ["Health", "expense"],
  ["Insurance", "expense"],
  ["Transfers", "transfer"],
] as const;

type CategoryName = (typeof CATEGORY_DEFS)[number][0];

const GROCERS = ["FreshCo Market", "Baobab Grocer", "Corner Spaza Express"] as const;
const FUEL = ["Meridian Fuels", "Karoo Petroleum"] as const;
const DINING = ["Spoon & Fork Bistro", "Jacaranda Coffee Bar", "Bunny Chow Corner"] as const;
const TRANSPORT = ["Swift Taxi Co-op", "Metroline Bus Card", "RideNow Trip"] as const;

function iso(month: YearMonth, day: number): IsoDate {
  return `${month}-${String(Math.min(day, daysInMonth(month))).padStart(2, "0")}`;
}

/** Generates ~6 months of household activity ending on (and including) the anchor date. */
export function generateSyntheticDataset(
  seed = DEFAULT_SEED,
  anchor: IsoDate = DEFAULT_ANCHOR,
): SyntheticDataset {
  const random = createRandom(seed);
  const anchorMonth = anchor.slice(0, 7);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(anchorMonth, i - 5));

  const user = { id: random.uuid(), email: "demo@vantage.invalid" };
  const everyday: SyntheticAccount = {
    id: random.uuid(),
    label: "Everyday account",
    currencyCode: "ZAR",
    openingBalanceMinor: 1_842_317n,
  };
  const savings: SyntheticAccount = {
    id: random.uuid(),
    label: "Savings pocket",
    currencyCode: "ZAR",
    openingBalanceMinor: 2_500_000n,
  };
  const categories: SyntheticCategory[] = CATEGORY_DEFS.map(([name, type], index) => ({
    id: random.uuid(),
    name,
    type,
    colorIndex: index % 10,
  }));
  const cat = (name: CategoryName) => categories.find((c) => c.name === name)!.id;
  const batchId = random.uuid();

  const drafts: {
    account: SyntheticAccount;
    date: IsoDate;
    amount: Minor;
    text: string;
    category: CategoryName | null;
  }[] = [];
  const add = (
    account: SyntheticAccount,
    month: YearMonth,
    day: number,
    amount: Minor,
    text: string,
    category: CategoryName | null,
  ) => {
    const date = iso(month, day);
    if (date <= anchor) drafts.push({ account, date, amount, text, category });
  };

  for (const month of months) {
    // Income
    add(everyday, month, 25, 3_450_000n, "SALARY KESTREL LOGISTICS PTY", "Salary");
    // Fixed costs
    add(everyday, month, 1, -1_150_000n, "DEBIT ORDER WILLOWBROOK LETTINGS", "Rent");
    add(everyday, month, 3, -89_000n, "DEBIT ORDER PROTEA MUTUAL INSURANCE", "Insurance");
    add(everyday, month, 7, -29_900n, "SKYLINK MOBILE DATA BUNDLE", "Data & airtime");
    add(everyday, month, 12, -19_900n, "STREAMWAVE SUBSCRIPTION", "Subscriptions");
    add(everyday, month, 18, -7_999n, "TUNEBOX MUSIC", "Subscriptions");
    add(everyday, month, 2, random.rand(780, 1_150), "EASTVALE PREPAID ELECTRICITY", "Utilities");
    add(everyday, month, 20, random.rand(420, 560), "CITY OF EASTVALE WATER & REFUSE", "Utilities");
    // Savings transfer, both legs
    add(everyday, month, 26, -300_000n, "TRANSFER TO SAVINGS POCKET", "Transfers");
    add(savings, month, 26, 300_000n, "TRANSFER FROM EVERYDAY ACCOUNT", "Transfers");
    // Variable spending
    for (let i = 0, n = random.int(6, 9); i < n; i += 1) {
      add(
        everyday,
        month,
        random.int(1, 28),
        -random.rand(180, 1_650),
        `${random.pick(GROCERS)} PURCHASE`,
        "Groceries",
      );
    }
    for (let i = 0, n = random.int(2, 4); i < n; i += 1) {
      add(
        everyday,
        month,
        random.int(1, 28),
        -random.rand(550, 980),
        `${random.pick(FUEL)}`,
        "Fuel",
      );
    }
    for (let i = 0, n = random.int(2, 4); i < n; i += 1) {
      add(
        everyday,
        month,
        random.int(1, 28),
        -random.rand(45, 180),
        `AIRTIME TOP-UP SKYLINK`,
        "Data & airtime",
      );
    }
    for (let i = 0, n = random.int(3, 6); i < n; i += 1) {
      add(
        everyday,
        month,
        random.int(1, 28),
        -random.rand(25, 140),
        `${random.pick(TRANSPORT)}`,
        "Transport",
      );
    }
    for (let i = 0, n = random.int(2, 5); i < n; i += 1) {
      add(
        everyday,
        month,
        random.int(1, 28),
        -random.rand(95, 520),
        `${random.pick(DINING)}`,
        "Eating out",
      );
    }
    if (random.next() < 0.5) {
      add(
        everyday,
        month,
        random.int(5, 25),
        -random.rand(120, 690),
        "HILLSIDE PHARMACY",
        "Health",
      );
    }
    // Savings interest
    add(savings, month, 28, random.rand(95, 140), "INTEREST CREDIT", "Other income");
  }

  // A few irregular items, placed relative to the anchor so the story stays coherent.
  add(everyday, months[2]!, 14, -420_000n, "AUTO SERVICE CENTRE EASTVALE", null);
  add(everyday, months[3]!, 9, 235_000n, "TAX REFUND REF 2026", "Other income");
  add(everyday, months[4]!, 21, -86_000n, "MARKETPLACE ORDER 55821", null);

  drafts.sort((a, b) =>
    a.date === b.date ? a.text.localeCompare(b.text) : a.date.localeCompare(b.date),
  );

  const occurrences = new Map<string, number>();
  const transactions: SyntheticTransaction[] = drafts.map((draft) => {
    const cleaned = cleanDescription(draft.text);
    const key = `${draft.account.id}|${draft.date}|${draft.amount}|${cleaned}`;
    const occurrence = (occurrences.get(key) ?? 0) + 1;
    occurrences.set(key, occurrence);
    return {
      id: random.uuid(),
      accountId: draft.account.id,
      postedDate: draft.date,
      amountMinor: draft.amount,
      description: draft.text,
      cleanedDescription: cleaned,
      fingerprint: transactionFingerprint({
        accountId: draft.account.id,
        postedDate: draft.date,
        amountMinor: draft.amount,
        cleanedDescription: cleaned,
        occurrence,
      }),
      splits: [
        {
          id: random.uuid(),
          categoryId: draft.category ? cat(draft.category) : null,
          amountMinor: draft.amount,
          note: null,
        },
      ],
      categorisedBy: draft.category ? "rule" : "none",
    };
  });

  const BUDGET_LIMITS: [CategoryName, Minor][] = [
    ["Groceries", 650_000n],
    ["Fuel", 260_000n],
    ["Utilities", 170_000n],
    ["Data & airtime", 55_000n],
    ["Transport", 45_000n],
    ["Subscriptions", 30_000n],
    ["Eating out", 90_000n],
    ["Health", 50_000n],
  ];
  const budgets: SyntheticBudget[] = months.flatMap((month) =>
    BUDGET_LIMITS.map(([name, limit]) => ({
      id: random.uuid(),
      categoryId: cat(name),
      yearMonth: month,
      limitMinor: limit,
    })),
  );

  const RULES: [string, CategoryName, string][] = [
    ["SALARY", "Salary", "Salary payments"],
    ["WILLOWBROOK", "Rent", "Willowbrook rent"],
    ["FRESHCO", "Groceries", "FreshCo Market"],
    ["BAOBAB GROCER", "Groceries", "Baobab Grocer"],
    ["SPAZA", "Groceries", "Corner spaza"],
    ["MERIDIAN FUELS", "Fuel", "Meridian Fuels"],
    ["KAROO PETROLEUM", "Fuel", "Karoo Petroleum"],
    ["EASTVALE", "Utilities", "Eastvale municipal account"],
    ["SKYLINK", "Data & airtime", "Skylink mobile"],
    ["TRANSFER", "Transfers", "Transfers between accounts"],
  ];
  const rules: SyntheticRule[] = RULES.map(([value, name, label], index) => ({
    id: random.uuid(),
    name: label,
    priority: (index + 1) * 10,
    matcher: { field: "description", operator: "contains", value },
    categoryId: cat(name),
  }));

  const firstMonth = months[0]!;
  const recurring: SyntheticRecurring[] = [
    ["Salary", "Kestrel Logistics salary", 3_450_000n, 25],
    ["Rent", "Willowbrook rent", -1_150_000n, 1],
    ["Insurance", "Protea Mutual cover", -89_000n, 3],
    ["Data & airtime", "Skylink data bundle", -29_900n, 7],
    ["Subscriptions", "Streamwave", -19_900n, 12],
    ["Subscriptions", "Tunebox", -7_999n, 18],
  ].map(([category, label, amount, day]) => ({
    id: random.uuid(),
    accountId: everyday.id,
    categoryId: cat(category as CategoryName),
    label: label as string,
    amountMinor: amount as Minor,
    cadence: "monthly" as const,
    startsOn: iso(firstMonth, day as number),
  }));

  return {
    user,
    accounts: [everyday, savings],
    categories,
    transactions,
    budgets,
    rules,
    recurring,
    batchId,
    months,
  };
}
