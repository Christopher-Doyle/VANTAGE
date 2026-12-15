import type { CategoryOption } from "./types";

/** Category name with its palette dot. The name is always shown, so colour is never the only cue. */
export function CategoryChip({ category }: { category: CategoryOption | null | undefined }) {
  if (!category) {
    return (
      <span className="category-chip" data-empty>
        <span className="category-chip__dot" aria-hidden="true" />
        Uncategorised
      </span>
    );
  }
  return (
    <span className="category-chip">
      <span
        className="category-chip__dot"
        aria-hidden="true"
        style={{ background: dotColour(category) }}
      />
      {category.name}
    </span>
  );
}

/**
 * Spending categories take the categorical palette. Income is always green and transfers are
 * neutral, so a dot never borrows the red that marks money going out.
 */
function dotColour(category: CategoryOption): string {
  if (category.type === "income") return "var(--success)";
  if (category.type === "transfer") return "var(--fg-subtle)";
  return `var(--cat-${category.colorIndex % 10})`;
}

export function CategoryOptions({
  categories,
  emptyLabel = "Uncategorised",
}: {
  categories: CategoryOption[];
  /** Label for the empty choice, e.g. a prompt when a category is required. */
  emptyLabel?: string;
}) {
  const groups: [string, CategoryOption["type"]][] = [
    ["Spending", "expense"],
    ["Income", "income"],
    ["Transfers", "transfer"],
  ];
  return (
    <>
      <option value="">{emptyLabel}</option>
      {groups.map(([label, type]) => {
        const items = categories.filter((c) => c.type === type);
        if (items.length === 0) return null;
        return (
          <optgroup key={type} label={label}>
            {items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}
