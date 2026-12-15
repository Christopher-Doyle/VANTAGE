import type { ColumnMapping, DateFormat, RowError } from "@/lib/domain/statement";

/** JSON shapes returned by the import API. Money arrives as integer strings (minor units). */
export type PlannedRowJson = {
  line: number;
  postedDate: string;
  amountMinor: string;
  description: string;
  cleanedDescription: string;
  sourceReference: string | null;
  occurrence: number;
  fingerprint: string;
  status: "new" | "duplicate" | "possible_duplicate";
  reason: "exact_match" | "similar_nearby" | "repeated_in_file" | null;
  matches: string[];
  defaultDecision: "keep" | "skip";
};

export type PreviewJson = {
  fileHash: string;
  encoding: string;
  delimiter: string;
  header: string[] | null;
  sample: string[][];
  rowCount: number;
  suggestion: {
    mapping: ColumnMapping | null;
    unresolved: ("date" | "description" | "amount")[];
    dateAlternatives: DateFormat[];
  };
  mapping: ColumnMapping | null;
  mappingSource: "chosen" | "previous_import" | "detected" | null;
  layout: string | null;
  errors: RowError[];
  plan: {
    rows: PlannedRowJson[];
    counts: { total: number; new: number; duplicate: number; possibleDuplicate: number };
  } | null;
  matches: { id: string; postedDate: string; amountMinor: string; description: string }[];
};

export type CommitJson = {
  batchId: string;
  status: "completed";
  counts: {
    inserted: number;
    skippedDuplicates: number;
    skippedByUser: number;
    keptDuplicates: number;
    errors: number;
    categorisedByRules: number;
  };
  replayed: boolean;
};

export type AccountOption = { id: string; label: string; currency: string };

export type Decision = "keep" | "skip";
