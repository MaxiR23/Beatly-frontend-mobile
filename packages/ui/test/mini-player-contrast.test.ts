// packages/ui/test/mini-player-contrast.test.ts
//
// Cross-cutting test: the mini player's text over its filtered tint with the lightest cover color the backend sends.
//
// Tested:
// - color.overlay.onImage and the text colors, as arithmetic on the tokens
//
// What is covered:
// - the title (primary) has 9.3:1 over the lightest cover color under the filter
// - the subtitle (secondary) has 4.0:1 there, below 4.5:1: the ratio is stated, not a threshold met
//
// Run with: pnpm --filter @beatly/ui test -- mini-player-contrast
//
// SEE: packages/ui/src/components/GlassSurface.tsx, docs/adr/043-android-dock-eased-fade-behind-the-mini-player.md

import { describe, expect, it } from "@jest/globals";

import { color } from "../src/tokens/color.ts";

// The backend darkens a cover color until white on it is 4.5:1 ("White becomes #767676", conventions.md,
// Adjustment to the dark theme): the lightest color the tint can have.
const LIGHTEST = "#767676";

type Channels = readonly [number, number, number];

function channels(hex: string): Channels {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: Channels): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Channels, b: Channels) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

// The filter is black at an alpha: each channel of the tint keeps the rest.
function filtered(hex: string): Channels {
  const alpha = Number(/^rgba\(0, 0, 0, ([\d.]+)\)$/.exec(color.overlay.onImage)?.[1]);
  const [r, g, b] = channels(hex);
  return [r * (1 - alpha), g * (1 - alpha), b * (1 - alpha)];
}

describe("mini player contrast", () => {
  it("the title has 9.3:1 over the lightest cover color under the filter", () => {
    expect(contrast(channels(color.text.primary), filtered(LIGHTEST))).toBeCloseTo(9.32, 1);
  });

  it("the subtitle has 4.0:1 over the lightest cover color under the filter", () => {
    expect(contrast(channels(color.text.secondary), filtered(LIGHTEST))).toBeCloseTo(4.01, 1);
  });
});
