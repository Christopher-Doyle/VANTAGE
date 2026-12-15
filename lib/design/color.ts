/**
 * Minimal OKLCH → sRGB conversion and WCAG contrast maths, used to keep the design
 * tokens honest in tests. Formulas follow Björn Ottosson's OKLab definition.
 */
export type Oklch = { l: number; c: number; h: number; alpha?: number };
type LinearRgb = [number, number, number];

export function parseOklch(value: string): Oklch | null {
  const match = /^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+))?\s*\)$/.exec(
    value.trim(),
  );
  if (!match) return null;
  const [, l, c, h, alpha] = match;
  return {
    l: Number(l) / 100,
    c: Number(c),
    h: Number(h),
    ...(alpha === undefined ? {} : { alpha: Number(alpha) }),
  };
}

export function oklchToLinearRgb({ l, c, h }: Oklch): LinearRgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l3 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m3 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s3 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
}

export function isInSrgbGamut(color: Oklch, tolerance = 0.002): boolean {
  return oklchToLinearRgb(color).every((v) => v >= -tolerance && v <= 1 + tolerance);
}

function relativeLuminance(color: Oklch): number {
  const [r, g, b] = oklchToLinearRgb(color).map((v) => Math.min(1, Math.max(0, v))) as LinearRgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground: Oklch, background: Oklch): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
