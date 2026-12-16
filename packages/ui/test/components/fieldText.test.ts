// packages/ui/test/components/fieldText.test.ts
//
// Tests for the text style of a text field's entry.
//
// Tested:
// - fieldText
//
// What is covered:
// - iOS single-line: typography.field's size and weight and no lineHeight
// - Android single-line: typography.field with includeFontPadding false and textAlignVertical center
// - multiline keeps typography.field's line height on iOS and Android
//
// Run with: pnpm --filter @beatly/ui test -- fieldText
//
// SEE: packages/ui/src/components/fieldText.ts

import { afterEach, describe, expect, it } from "@jest/globals";
import { Platform } from "react-native";

import { fieldText } from "../../src/components/fieldText.ts";
import { typography } from "../../src/tokens/typography.ts";

afterEach(() => {
  Platform.OS = "ios";
});

describe("fieldText", () => {
  it("iOS single-line: typography.field's size and weight, no lineHeight", () => {
    const style = fieldText();
    expect(style.fontSize).toBe(typography.field.fontSize);
    expect(style.fontWeight).toBe(typography.field.fontWeight);
    expect(style.lineHeight).toBeUndefined();
  });

  it("Android single-line: typography.field with includeFontPadding false and textAlignVertical center", () => {
    Platform.OS = "android";
    expect(fieldText()).toEqual({
      ...typography.field,
      includeFontPadding: false,
      textAlignVertical: "center",
    });
  });

  it.each(["ios", "android"] as const)(
    "multiline keeps typography.field's line height on %s",
    (os) => {
      Platform.OS = os;
      expect(fieldText(true)).toEqual({ ...typography.field });
    },
  );
});
