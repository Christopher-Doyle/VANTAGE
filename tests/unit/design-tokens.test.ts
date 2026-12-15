import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio, isInSrgbGamut, parseOklch, type Oklch } from "@/lib/design/color";

const css = readFileSync("styles/tokens.css", "utf8");

function block(selector: string): Map<string, Oklch> {
  const start = css.indexOf(selector);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  const tokens = new Map<string, Oklch>();
  for (const [, name, value] of body.matchAll(/--([\w-]+):\s*(oklch\([^)]*\));/g)) {
    const parsed = parseOklch(value!);
    if (parsed) tokens.set(name!, parsed);
  }
  return tokens;
}

const shared = block(":root {\n  /* Category");
const themes = {
  dark: block('[data-theme="dark"]'),
  light: block('[data-theme="light"]'),
};

function token(map: Map<string, Oklch>, name: string): Oklch {
  const value = map.get(name);
  if (!value) throw new Error(`missing token --${name}`);
  return value;
}

describe("design tokens meet WCAG 2.2 AA contrast", () => {
  for (const [theme, tokens] of Object.entries(themes)) {
    const surfaces = ["canvas", "surface-1", "surface-2", "surface-3"].map((s) => token(tokens, s));

    it(`${theme}: body and muted text reach 4.5:1 on every surface`, () => {
      for (const surface of surfaces) {
        for (const text of ["fg", "fg-muted", "accent-text", "success-text", "danger-text"]) {
          expect(contrastRatio(token(tokens, text), surface)).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    it(`${theme}: text on the primary button reaches 4.5:1`, () => {
      expect(
        contrastRatio(token(tokens, "fg-on-accent"), token(tokens, "accent-strong")),
      ).toBeGreaterThanOrEqual(4.5);
    });

    it(`${theme}: category fills reach 3:1 against cards`, () => {
      for (let i = 0; i < 10; i += 1) {
        const category = token(shared, `cat-${i}`);
        expect(contrastRatio(category, token(tokens, "surface-1"))).toBeGreaterThanOrEqual(3);
      }
    });
  }

  it("category hues share lightness and chroma and stay inside sRGB", () => {
    const categories = Array.from({ length: 10 }, (_, i) => token(shared, `cat-${i}`));
    for (const category of categories) {
      expect(category.l).toBe(categories[0]!.l);
      expect(category.c).toBe(categories[0]!.c);
      expect(isInSrgbGamut(category)).toBe(true);
    }
  });

  it("rejects malformed colour strings", () => {
    expect(parseOklch("#101827")).toBeNull();
    expect(parseOklch("oklch(50% 0.1)")).toBeNull();
  });
});
