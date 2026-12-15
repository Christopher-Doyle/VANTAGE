/** A quiet dash for an empty cell. Screen readers hear the word instead of "dash". */
export function NoValue({ label = "None" }: { label?: string }) {
  return (
    <span className="muted">
      <span aria-hidden="true">—</span>
      <span className="visually-hidden">{label}</span>
    </span>
  );
}
