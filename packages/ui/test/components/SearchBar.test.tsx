// packages/ui/test/components/SearchBar.test.tsx
//
// Tests for the SearchBar's clear button and submit.
//
// Tested:
// - SearchBar
//
// What is covered:
// - The clear button appears only with text and empties it
// - The keyboard's submit calls onSubmit
// - The field is layout.fieldHeight high on iOS and layout.fieldHeightAndroid on Android, its text is typography.field's size with no lineHeight on iOS and, on Android, with includeFontPadding false and textAlignVertical center, and the clear button is squared to the same height
//
// Run with: pnpm --filter @beatly/ui test -- SearchBar
//
// SEE: packages/ui/src/components/SearchBar.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { Platform } from "react-native";

import { SearchBar } from "../../src/components/SearchBar.tsx";
import { layout } from "../../src/tokens/spacing.ts";
import { typography } from "../../src/tokens/typography.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

afterEach(() => {
  Platform.OS = "ios";
});

function bar(value: string, onChangeText = jest.fn(), onSubmit = jest.fn()) {
  return (
    <SearchBar
      value={value}
      onChangeText={onChangeText}
      placeholder="Search"
      accessibilityLabel="Search field"
      clearLabel="Clear"
      onSubmit={onSubmit}
    />
  );
}

describe("SearchBar", () => {
  it("shows no clear button while the text is empty", async () => {
    await render(bar(""));
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });

  it("shows the clear button with text and empties the text when pressed", async () => {
    const onChangeText = jest.fn();
    await render(bar("abc", onChangeText));
    await fireEvent.press(screen.getByRole("button", { name: "Clear" }));
    expect(onChangeText).toHaveBeenCalledWith("");
  });

  it("calls onSubmit when the keyboard submits", async () => {
    const onSubmit = jest.fn();
    await render(bar("abc", jest.fn(), onSubmit));
    await fireEvent(screen.getByLabelText("Search field"), "submitEditing");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("draws the field at the iOS field height with a 16, no lineHeight text and a squared clear button", async () => {
    await render(bar("abc"));
    const input = screen.getByLabelText("Search field");
    expect(flatStyle(input.props.style).fontSize).toBe(typography.field.fontSize);
    expect(flatStyle(input.props.style).lineHeight).toBeUndefined();
    expect(flatStyle(input.parent?.props.style).height).toBe(layout.fieldHeight);
    const clear = screen.getByRole("button", { name: "Clear" });
    expect(flatStyle(clear.props.style).height).toBe(layout.fieldHeight);
    expect(flatStyle(clear.props.style).width).toBe(layout.fieldHeight);
  });

  it("draws the field at the Android field height with the text centered without font padding", async () => {
    Platform.OS = "android";
    await render(bar("abc"));
    const input = screen.getByLabelText("Search field");
    expect(flatStyle(input.props.style).includeFontPadding).toBe(false);
    expect(flatStyle(input.props.style).textAlignVertical).toBe("center");
    expect(flatStyle(input.parent?.props.style).height).toBe(layout.fieldHeightAndroid);
    const clear = screen.getByRole("button", { name: "Clear" });
    expect(flatStyle(clear.props.style).height).toBe(layout.fieldHeightAndroid);
  });
});
