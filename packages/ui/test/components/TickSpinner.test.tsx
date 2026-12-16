// packages/ui/test/components/TickSpinner.test.tsx
//
// Tests for the TickSpinner.
//
// Tested:
// - TickSpinner
//
// What is covered:
// - eight ticks with the token opacity ramp, in the AI accent or the inverse tone
// - the small and medium sizes
// - one tick step every motion.aiWorking.period / ticks ms on the native driver, and no run under reduce motion
// - decorative: hidden from assistive technology
//
// Run with: pnpm --filter @beatly/ui test -- TickSpinner
//
// SEE: packages/ui/src/components/TickSpinner.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { TickSpinner } from "../../src/components/TickSpinner.tsx";
import { color } from "../../src/tokens/color.ts";
import { icon } from "../../src/tokens/icon.ts";
import { motion } from "../../src/tokens/motion.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const timing = jest.spyOn(Animated, "timing");
const delay = jest.spyOn(Animated, "delay");
const hidden = { includeHiddenElements: true };

afterEach(() => {
  timing.mockClear();
  delay.mockClear();
});

describe("TickSpinner", () => {
  it("draws eight ticks with the opacity ramp in the AI accent", async () => {
    await render(<TickSpinner tone="aiAccent" reduceMotion={false} />);
    const ticks = screen.getAllByTestId("tick-spinner-tick", hidden);
    expect(ticks).toHaveLength(motion.aiWorking.ticks);
    expect(
      ticks.map((tick) => Math.round(Number(flatStyle(tick.props.style).opacity) * 100) / 100),
    ).toEqual([0.15, 0.27, 0.39, 0.51, 0.64, 0.76, 0.88, 1]);
    for (const tick of ticks) {
      expect(flatStyle(tick.props.style).backgroundColor).toBe(color.ai.accent);
    }
  });

  it("draws the inverse tone and the medium size", async () => {
    await render(<TickSpinner tone="inverse" size="md" reduceMotion={false} />);
    for (const tick of screen.getAllByTestId("tick-spinner-tick", hidden)) {
      expect(flatStyle(tick.props.style).backgroundColor).toBe(color.text.inverse);
    }
    expect(flatStyle(screen.getByTestId("tick-spinner", hidden).props.style)).toMatchObject({
      width: icon.size.md,
      height: icon.size.md,
    });
  });

  it("steps one tick every period / ticks ms on the native driver", async () => {
    await render(<TickSpinner tone="aiAccent" reduceMotion={false} />);
    expect(
      delay.mock.calls.filter(
        (call) => call[0] === motion.aiWorking.period / motion.aiWorking.ticks,
      ),
    ).toHaveLength(motion.aiWorking.ticks);
    for (const call of timing.mock.calls) expect(call[1].useNativeDriver).toBe(true);
  });

  it("does not turn under reduce motion", async () => {
    await render(<TickSpinner tone="aiAccent" reduceMotion />);
    expect(timing).not.toHaveBeenCalled();
    expect(
      flatStyle(screen.getByTestId("tick-spinner", hidden).props.style).transform,
    ).toBeUndefined();
  });

  it("is hidden from assistive technology", async () => {
    await render(<TickSpinner tone="aiAccent" reduceMotion={false} />);
    expect(screen.queryByTestId("tick-spinner")).toBeNull();
    expect(screen.getByTestId("tick-spinner", hidden).props.importantForAccessibility).toBe(
      "no-hide-descendants",
    );
  });
});
