export type MatcherJson = {
  field: "description";
  operator: "contains" | "starts_with" | "equals";
  value: string;
  direction: "any" | "debit" | "credit";
  minAbsMinor?: string;
  maxAbsMinor?: string;
};

export type RuleJson = {
  id: string;
  name: string;
  priority: number;
  enabled: boolean;
  categoryId: string;
  matcher: MatcherJson;
};
