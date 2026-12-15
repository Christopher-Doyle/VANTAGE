import { Check } from "lucide-react";

export const STEPS = [
  "Choose file",
  "Map columns",
  "Preview",
  "Review duplicates",
  "Import",
] as const;

/** Progress through the import. The steps are a real sequence, so they are numbered. */
export function Stepper({ current }: { current: number }) {
  return (
    <nav aria-label="Import progress" className="stepper-wrap">
      <p className="stepper__compact">
        Step {current + 1} of {STEPS.length}: {STEPS[current]}
      </p>
      <ol className="stepper">
        {STEPS.map((label, index) => {
          const state = index < current ? "done" : index === current ? "current" : "upcoming";
          return (
            <li
              key={label}
              className="stepper__step"
              data-state={state}
              aria-current={state === "current" ? "step" : undefined}
            >
              <span className="stepper__index" aria-hidden="true">
                {state === "done" ? <Check size={14} strokeWidth={2.25} /> : index + 1}
              </span>
              <span className="stepper__label">
                {label}
                {state === "done" && <span className="visually-hidden"> (completed)</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
