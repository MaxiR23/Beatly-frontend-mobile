// packages/ui/test/components/ActionBar.test.tsx
//
// Tests for the ActionBar.
//
// Tested:
// - ActionBar
//
// What is covered:
// - its children drawn on the raised surface with a top line, the bottom inset plus spacing.md below them
// - one rise over motion.aiHistory.bar at mount, on the native driver
// - reduce motion: the same run drives only the opacity, no rise
//
// Run with: pnpm --filter @beatly/ui test -- ActionBar
//
// SEE: packages/ui/src/components/ActionBar.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { ActionBar } from "../../src/components/ActionBar.tsx";
import { Text } from "../../src/components/Text.tsx";
import { border } from "../../src/tokens/border.ts";
import { color } from "../../src/tokens/color.ts";
import { motion } from "../../src/tokens/motion.ts";
import { spacing } from "../../src/tokens/spacing.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const timing = jest.spyOn(Animated, "timing");

afterEach(() => {
  timing.mockClear();
});

const bar = (reduceMotion: boolean) => (
  <ActionBar reduceMotion={reduceMotion} bottomInset={20}>
    <Text>Pin</Text>
  </ActionBar>
);

describe("ActionBar", () => {
  it("draws its children on the raised surface with a top line and the bottom inset", async () => {
    await render(bar(false));
    expect(screen.getByText("Pin")).toBeTruthy();
    expect(flatStyle(screen.getByTestId("action-bar").props.style)).toMatchObject({
      backgroundColor: color.surface.raised,
      borderTopWidth: border.width,
      borderTopColor: color.surface.border,
      paddingBottom: 20 + spacing.md,
    });
  });

  it("rises once over motion.aiHistory.bar on the native driver", async () => {
    await render(bar(false));
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0]?.[1]).toMatchObject({
      toValue: 1,
      duration: motion.aiHistory.bar,
      useNativeDriver: true,
    });
    expect(flatStyle(screen.getByTestId("action-bar").props.style).transform).toEqual([
      { translateY: 0 },
    ]);
  });

  it("only fades under reduce motion", async () => {
    await render(bar(true));
    expect(timing.mock.calls[0]?.[1]).toMatchObject({ duration: motion.aiHistory.bar });
    expect(flatStyle(screen.getByTestId("action-bar").props.style).transform).toEqual([]);
  });
});
