// packages/ui/test/components/ChoiceRow.test.tsx
//
// Tests for the ChoiceRow.
//
// Tested:
// - ChoiceRow
//
// What is covered:
// - the title, the optional subtitle and badge (in the AI tone)
// - the check of the chosen one and the radio state for assistive technology
// - the press, and a disabled row not pressing
// - the minimum height from the choice row token
//
// Run with: pnpm --filter @beatly/ui test -- ChoiceRow
//
// SEE: packages/ui/src/components/ChoiceRow.tsx

import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { ChoiceRow } from "../../src/components/ChoiceRow.tsx";
import { color } from "../../src/tokens/color.ts";
import { layout } from "../../src/tokens/spacing.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

describe("ChoiceRow", () => {
  it("draws the title, the subtitle and the badge in the AI tone", async () => {
    await render(
      <ChoiceRow
        title="Claude"
        subtitle="Anthropic"
        badge="Recommended"
        selected={false}
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText("Claude")).toBeTruthy();
    expect(screen.getByText("Anthropic")).toBeTruthy();
    expect(flatStyle(screen.getByText("Recommended").props.style).color).toBe(color.ai.label);
  });

  it("draws no subtitle and no badge when none is given", async () => {
    await render(<ChoiceRow title="Claude" selected={false} onPress={jest.fn()} />);
    expect(screen.queryByText("Recommended")).toBeNull();
    expect(screen.getAllByText(/./)).toHaveLength(1);
  });

  it("is a radio, selected only for the chosen one", async () => {
    await render(
      <>
        <ChoiceRow title="A" selected onPress={jest.fn()} testID="a" />
        <ChoiceRow title="B" selected={false} onPress={jest.fn()} testID="b" />
      </>,
    );
    expect(screen.getByTestId("a").props.accessibilityRole).toBe("radio");
    expect(screen.getByTestId("a").props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId("b").props.accessibilityState).toMatchObject({ selected: false });
  });

  it("draws the check only on the chosen one", async () => {
    await render(
      <>
        <ChoiceRow title="A" selected onPress={jest.fn()} testID="a" />
        <ChoiceRow title="B" selected={false} onPress={jest.fn()} testID="b" />
      </>,
    );
    const marks = (id: string) =>
      (JSON.stringify(screen.getByTestId(id).children).match(/"stroke"/g) ?? []).length;
    expect(marks("a")).toBeGreaterThan(0);
    expect(marks("b")).toBe(0);
  });

  it("presses, and does not press when disabled", async () => {
    const onPress = jest.fn();
    await render(<ChoiceRow title="A" selected={false} onPress={onPress} testID="a" />);
    await fireEvent.press(screen.getByTestId("a"));
    expect(onPress).toHaveBeenCalledTimes(1);
    await render(<ChoiceRow title="B" selected={false} disabled onPress={onPress} testID="b" />);
    await fireEvent.press(screen.getByTestId("b"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("is at least the choice row height tall", async () => {
    await render(<ChoiceRow title="A" selected={false} onPress={jest.fn()} testID="a" />);
    const style = flatStyle(screen.getByTestId("a").props.style as never);
    expect(style.minHeight).toBe(layout.choiceRowHeight);
  });
});
