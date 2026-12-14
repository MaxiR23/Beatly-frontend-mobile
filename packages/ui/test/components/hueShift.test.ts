// packages/ui/test/components/hueShift.test.ts
//
// Tests for the AI cover's color helpers.
//
// Tested:
// - rotateHue, clearAlpha
//
// What is covered:
// - a hex color rotated by 0, 120, a negative and a full turn, keeping its lightness and saturation
// - rgb and rgba colors rotated keeping their alpha, grays that do not change, any other input returned unchanged
// - clearAlpha keeping the channels and zeroing the alpha
//
// Run with: pnpm --filter @beatly/ui test -- hueShift
//
// SEE: packages/ui/src/components/hueShift.ts

import { describe, expect, it } from "@jest/globals";

import { clearAlpha, rotateHue } from "../../src/components/hueShift.ts";

describe("rotateHue", () => {
  it("keeps a color at 0 degrees and after a full turn", () => {
    expect(rotateHue("#ff0000", 0)).toBe("#ff0000");
    expect(rotateHue("#ff0000", 360)).toBe("#ff0000");
  });

  it("rotates red to green at 120 degrees and to blue at -120", () => {
    expect(rotateHue("#ff0000", 120)).toBe("#00ff00");
    expect(rotateHue("#ff0000", -120)).toBe("#0000ff");
  });

  it("keeps the alpha of an rgba color and writes it as rgba", () => {
    expect(rotateHue("rgba(255,0,0,0.4)", 120)).toBe("rgba(0, 255, 0, 0.4)");
    expect(rotateHue("rgb(255, 0, 0)", 120)).toBe("rgba(0, 255, 0, 1)");
  });

  it("leaves a gray unchanged", () => {
    expect(rotateHue("#808080", 30)).toBe("#808080");
  });

  it("returns any other input as it came", () => {
    expect(rotateHue("transparent", 30)).toBe("transparent");
    expect(rotateHue("#fff", 30)).toBe("#fff");
  });
});

describe("clearAlpha", () => {
  it("keeps the channels and sets the alpha to 0", () => {
    expect(clearAlpha("rgba(94,234,212,0.6)")).toBe("rgba(94, 234, 212, 0)");
    expect(clearAlpha("#ff0000")).toBe("rgba(255, 0, 0, 0)");
  });

  it("returns any other input as it came", () => {
    expect(clearAlpha("transparent")).toBe("transparent");
  });
});
