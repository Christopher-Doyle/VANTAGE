/**
 * Round axis ticks for money charts, in minor units. Steps are 1, 2, 2.5 or 5 times a
 * power of ten in major units, so an axis reads R 0, R 10 000, R 20 000 rather than
 * R 9 500, R 19 000.
 */
import type { Minor } from "./money";

const STEPS = [10n, 20n, 25n, 50n];

export function niceTicks(maxMinor: Minor, targetCount = 4, minorPerMajor = 100n): Minor[] {
  if (maxMinor <= 0n) return [0n, minorPerMajor];
  const target = BigInt(Math.max(1, targetCount));
  let magnitude = minorPerMajor; // one major unit, scaled by 1/10 below
  // Grow the magnitude until the largest step times the target count covers the max.
  while (magnitude * 50n * target < maxMinor * 10n) magnitude *= 10n;
  for (const step of STEPS) {
    const size = (magnitude * step) / 10n;
    if (size * target >= maxMinor) {
      const count = (maxMinor + size - 1n) / size;
      return Array.from({ length: Number(count) + 1 }, (_, i) => BigInt(i) * size);
    }
  }
  const size = magnitude * 10n;
  const count = (maxMinor + size - 1n) / size;
  return Array.from({ length: Number(count) + 1 }, (_, i) => BigInt(i) * size);
}

function floorTo(value: Minor, step: Minor): Minor {
  const q = value / step;
  return (value < 0n && q * step !== value ? q - 1n : q) * step;
}

function ceilTo(value: Minor, step: Minor): Minor {
  const q = value / step;
  return (value > 0n && q * step !== value ? q + 1n : q) * step;
}

/**
 * Round ticks covering `minMinor` to `maxMinor`, either of which may be negative, as for a
 * projected balance. Zero is not forced in: a balance line needs no zero baseline.
 */
export function niceRange(
  minMinor: Minor,
  maxMinor: Minor,
  targetCount = 4,
  minorPerMajor = 100n,
): Minor[] {
  if (minMinor > maxMinor) [minMinor, maxMinor] = [maxMinor, minMinor];
  const target = BigInt(Math.max(1, targetCount));
  let span = maxMinor - minMinor;
  if (span === 0n) {
    const size = minMinor < 0n ? -minMinor : minMinor;
    span = size > 0n ? size / 10n || 1n : minorPerMajor;
  }
  let magnitude = minorPerMajor;
  while (magnitude * 50n * target < span * 10n) magnitude *= 10n;
  for (const factor of [...STEPS, 100n]) {
    const step = (magnitude * factor) / 10n;
    const low = floorTo(minMinor, step);
    const high = ceilTo(maxMinor, step);
    const count = (high - low) / step;
    if (count <= target + 1n) {
      const ticks: Minor[] = [];
      for (let t = low; t <= high; t += step) ticks.push(t);
      return ticks.length > 1 ? ticks : [low, low + step];
    }
  }
  return [floorTo(minMinor, magnitude * 10n), ceilTo(maxMinor, magnitude * 10n)];
}
