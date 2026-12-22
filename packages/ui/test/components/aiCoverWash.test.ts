// packages/ui/test/components/aiCoverWash.test.ts
//
// Tests for the color behind a screen with an AI cover.
//
// Tested:
// - aiCoverWash
//
// What is covered:
// - every family at every hue from -30 to 30 keeping white text at 4.5:1 and 1.5:1 over the background
// - the hue changing the result
// - every family's wash being a color the family already has
//
// Run with: pnpm --filter @beatly/ui test -- aiCoverWash
//
// SEE: packages/ui/src/components/aiCoverWash.ts

import { describe, expect, it } from "@jest/globals";

import { aiCoverWash } from "../../src/components/aiCoverWash.ts";
import { aiCover, type AiCoverFamily } from "../../src/tokens/aiCover.ts";
import { color } from "../../src/tokens/color.ts";

const families = Object.keys(aiCover.families) as AiCoverFamily[];
const hues = Array.from({ length: 61 }, (_, i) => i - 30);

const channel = (value: number): number => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string): number => {
  const n = Number.parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
  );
};

const contrast = (a: string, b: string): number => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
};

describe("aiCoverWash", () => {
  it.each(families)("keeps %s readable and visible at every hue", (family) => {
    for (const hue of hues) {
      const wash = aiCoverWash({ family, hue });
      expect(contrast("#ffffff", wash)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(wash, color.surface.base)).toBeGreaterThanOrEqual(1.5);
    }
  });

  it.each(families)("changes %s with the hue", (family) => {
    expect(aiCoverWash({ family, hue: -30 })).not.toBe(aiCoverWash({ family, hue: 30 }));
  });

  it.each(families)("takes %s's wash from a color the family already has", (family) => {
    const { wash, ...rest } = aiCover.families[family];
    expect(JSON.stringify(rest)).toContain(wash);
  });
});
