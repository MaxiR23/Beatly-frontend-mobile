// packages/ui/test/components/darkThemeColor.test.ts
//
// Tests for the adjustment of a color to the dark theme.
//
// Tested:
// - adjustForDarkTheme
//
// What is covered:
// - the backend's documented values: a light color darkened, a near-black and white moved, a color already in range unchanged
//
// Run with: pnpm --filter @beatly/ui test -- darkThemeColor
//
// SEE: packages/ui/src/components/darkThemeColor.ts

import { describe, expect, it } from "@jest/globals";

import { adjustForDarkTheme } from "../../src/components/darkThemeColor.ts";

describe("adjustForDarkTheme", () => {
  it.each([
    ["#f8b6c4", "#a16673"],
    ["#000000", "#323232"],
    ["#ffffff", "#767676"],
    ["#ee0000", "#ee0000"],
    ["#336699", "#336699"],
  ])("adjusts %s to %s", (input, output) => {
    expect(adjustForDarkTheme(input)).toBe(output);
  });
});
