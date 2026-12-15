/** Stored records by kind, as the deletion API reports them. */
export type DataCountsJson = {
  accounts: number;
  transactions: number;
  categories: number;
  budgets: number;
  rules: number;
  recurringItems: number;
  savedForecasts: number;
  importRecords: number;
  sessions: number;
  auditEvents: number;
};

const LABELS: [keyof DataCountsJson, string, string][] = [
  ["accounts", "account", "accounts"],
  ["transactions", "transaction and its splits", "transactions and their splits"],
  ["importRecords", "import record", "import records"],
  ["categories", "category", "categories"],
  ["budgets", "budget", "budgets"],
  ["rules", "categorisation rule", "categorisation rules"],
  ["recurringItems", "recurring item", "recurring items"],
  ["savedForecasts", "saved projection", "saved projections"],
  ["auditEvents", "activity log entry", "activity log entries"],
  ["sessions", "signed-in session", "signed-in sessions"],
];

/** Plain-language lines such as "1 234 transactions and their splits". */
export function describeCounts(counts: DataCountsJson): string[] {
  return LABELS.map(([key, one, many]) => {
    const n = counts[key];
    return `${n.toLocaleString("en-ZA")} ${n === 1 ? one : many}`;
  });
}
