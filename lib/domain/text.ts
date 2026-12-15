/**
 * Normalises a bank description for matching and duplicate detection: Unicode NFKC, upper
 * case, punctuation folded to spaces, whitespace collapsed. Digits are kept, because they
 * often distinguish genuinely different transactions. Safe to use in the browser.
 */
export function cleanDescription(raw: string): string {
  return raw
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[^\p{L}\p{N}&]+/gu, " ")
    .trim()
    .slice(0, 500);
}
