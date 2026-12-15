/** Budget data as the page hands it to the browser: money as decimal strings of cents. */
export type EvaluationJson = {
  limitMinor: string;
  carriedInMinor: string;
  availableMinor: string;
  spentMinor: string;
  remainingMinor: string;
  usedPercent: number;
  status: "on_track" | "warning" | "over";
};

export type BudgetLineJson = {
  categoryId: string;
  categoryName: string;
  colorIndex: number;
  spentMinor: string;
  budget: {
    id: string;
    version: number;
    rolloverMode: "none" | "carry_unspent";
    evaluation: EvaluationJson;
  } | null;
};

export type BudgetOverviewJson = {
  month: string;
  currency: string;
  lines: BudgetLineJson[];
  totals: {
    limitMinor: string;
    availableMinor: string;
    spentMinor: string;
    remainingMinor: string;
  };
  canCopyFromPrevious: boolean;
};
