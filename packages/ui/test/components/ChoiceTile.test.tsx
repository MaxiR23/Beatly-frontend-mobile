// packages/ui/test/components/ChoiceTile.test.tsx
//
// Tests for the ChoiceTile.
//
// Tested:
// - ChoiceTile
//
// What is covered:
// - the label and the glyph, a radio for assistive technology with its selected state
// - the resting look (card border on the raised surface) and the chosen look (focused border in the AI accent over the AI selected fill)
// - the height from the mood tile token, and the press
//
// Run with: pnpm --filter @beatly/ui test -- ChoiceTile
//
// SEE: packages/ui/src/components/ChoiceTile.tsx

import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { ChoiceTile } from "../../src/components/ChoiceTile.tsx";
import { border } from "../../src/tokens/border.ts";
import { color } from "../../src/tokens/color.ts";
import { layout } from "../../src/tokens/spacing.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const styleOf = (id: string) => flatStyle(screen.getByTestId(id).props.style as never);

describe("ChoiceTile", () => {
  it("is a radio with its label, selected only when chosen", async () => {
    await render(
      <>
        <ChoiceTile icon="smile" label="Good" selected onPress={jest.fn()} testID="a" />
        <ChoiceTile icon="frown" label="Bad" selected={false} onPress={jest.fn()} testID="b" />
      </>,
    );
    expect(screen.getByText("Good")).toBeTruthy();
    expect(screen.getByTestId("a").props.accessibilityRole).toBe("radio");
    expect(screen.getByTestId("a").props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId("b").props.accessibilityState).toMatchObject({ selected: false });
  });

  it("draws the resting look and the chosen look from tokens", async () => {
    await render(
      <>
        <ChoiceTile icon="smile" label="Good" selected onPress={jest.fn()} testID="a" />
        <ChoiceTile icon="frown" label="Bad" selected={false} onPress={jest.fn()} testID="b" />
      </>,
    );
    expect(styleOf("a")).toMatchObject({
      borderWidth: border.widthFocused,
      borderColor: color.ai.accent,
      backgroundColor: color.ai.selected,
    });
    expect(styleOf("b")).toMatchObject({
      borderWidth: border.width,
      borderColor: color.surface.border,
      backgroundColor: color.surface.raised,
    });
  });

  it("is the mood tile height tall and presses", async () => {
    const onPress = jest.fn();
    await render(
      <ChoiceTile icon="meh" label="So-so" selected={false} onPress={onPress} testID="a" />,
    );
    expect(styleOf("a").height).toBe(layout.moodTile);
    await fireEvent.press(screen.getByTestId("a"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
