// packages/ui/test/ai-color.test.ts
//
// Tests for the AI's color tokens.
//
// Tested:
// - color.ai
//
// What is covered:
// - the Glaciar values of the AI's label, accent, mark, fills, focus, halo and working line
// - the removed filled badge gradient is gone
//
// Run with: pnpm --filter @beatly/ui test -- ai-color
//
// SEE: packages/ui/src/tokens/color.ts

import { describe, expect, it } from "@jest/globals";

import { color } from "../src/tokens/color.ts";

describe("color.ai", () => {
  it("holds the Glaciar values", () => {
    expect(color.ai).toEqual({
      label: "#C4DCF2",
      accent: "#C4DCF2",
      selected: "rgba(196, 220, 242, 0.08)",
      mark: ["#EEF2F7", "#9FD4FF"],
      highlight: "rgba(196, 220, 242, 0.07)",
      highlightPeak: "rgba(196, 220, 242, 0.18)",
      glow: "rgba(159, 212, 255, 0.6)",
      shine: ["rgba(255, 255, 255, 0)", "rgba(255, 255, 255, 0.7)", "rgba(255, 255, 255, 0)"],
      stars: ["#EEF2F7", "#9FD4FF", "#C4DCF2"],
      focus: "rgba(196, 220, 242, 0.45)",
      halo: "rgba(159, 212, 255, 0.14)",
      workingText: "#6f6f6f",
      workingTextPeak: "#ffffff",
    });
  });

  it("has no filled badge gradient", () => {
    expect("badge" in color.ai).toBe(false);
  });
});
