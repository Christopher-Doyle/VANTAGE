import type { CategoryType } from "@/generated/prisma/client";

/** Starter categories for a new owner. Users can rename or add their own. */
export const DEFAULT_CATEGORIES: { name: string; type: CategoryType }[] = [
  { name: "Salary", type: "income" },
  { name: "Other income", type: "income" },
  { name: "Rent", type: "expense" },
  { name: "Groceries", type: "expense" },
  { name: "Fuel", type: "expense" },
  { name: "Utilities", type: "expense" },
  { name: "Data & airtime", type: "expense" },
  { name: "Transport", type: "expense" },
  { name: "Subscriptions", type: "expense" },
  { name: "Eating out", type: "expense" },
  { name: "Health", type: "expense" },
  { name: "Insurance", type: "expense" },
  { name: "Transfers", type: "transfer" },
];
