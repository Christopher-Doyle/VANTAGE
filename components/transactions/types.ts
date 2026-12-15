export type CategoryOption = {
  id: string;
  name: string;
  type: "income" | "expense" | "transfer";
  colorIndex: number;
};

/** A transaction as the API returns it: money as integer strings in minor units. */
export type TransactionJson = {
  id: string;
  postedDate: string;
  amountMinor: string;
  description: string;
  sourceReference: string | null;
  categorisedBy: "none" | "rule" | "manual";
  version: number;
  splits: { id: string; categoryId: string | null; amountMinor: string; note: string | null }[];
};

export type PageJson = { items: TransactionJson[]; nextCursor: string | null };
