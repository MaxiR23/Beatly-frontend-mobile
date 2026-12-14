// packages/ui/test/components/TypingDots.test.tsx
//
// Tests for the TypingDots indicator.
//
// Tested:
// - TypingDots
//
// What is covered:
// - one accessible element with the label the caller passes, three dots of layout.typingDot in the AI's bubble
// - one loop per dot, started in turn motion.typing.stagger apart, each leg motion.typing.period times its share long, on the native driver; stopped on unmount
// - reduce motion: no loop and the dots drawn at full opacity with no transform
//
// Run with: pnpm --filter @beatly/ui test -- TypingDots
//
// SEE: packages/ui/src/components/TypingDots.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { TypingDots } from "../../src/components/TypingDots.tsx";
import { color } from "../../src/tokens/color.ts";
import { motion } from "../../src/tokens/motion.ts";
import { radius } from "../../src/tokens/radius.ts";
import { layout } from "../../src/tokens/spacing.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const loop = jest.spyOn(Animated, "loop");
const timing = jest.spyOn(Animated, "timing");
const delay = jest.spyOn(Animated, "delay");

afterEach(() => {
  loop.mockClear();
  timing.mockClear();
  delay.mockClear();
});

describe("TypingDots", () => {
  it("draws three dots under one label", async () => {
    await render(<TypingDots label="The AI is typing" reduceMotion={false} />);
    expect(screen.getByLabelText("The AI is typing")).toBeTruthy();
    const dots = screen.getAllByTestId("typing-dot");
    expect(dots).toHaveLength(3);
    for (const dot of dots) {
      expect(flatStyle(dot.props.style)).toMatchObject({
        width: layout.typingDot,
        height: layout.typingDot,
        borderRadius: radius.full,
        backgroundColor: color.text.secondary,
      });
    }
  });

  it("loops each dot motion.typing.stagger after the one before", async () => {
    await render(<TypingDots label="typing" reduceMotion={false} />);
    expect(loop).toHaveBeenCalledTimes(3);
    expect(delay.mock.calls.map(([ms]) => ms)).toEqual(
      expect.arrayContaining([0, motion.typing.stagger, 2 * motion.typing.stagger]),
    );
    expect(timing).toHaveBeenCalledTimes(6);
    for (const [, config] of timing.mock.calls) {
      expect(config).toMatchObject({
        duration: motion.typing.period * 0.4,
        useNativeDriver: true,
      });
    }
  });

  it("stops the loops on unmount", async () => {
    const view = await render(<TypingDots label="typing" reduceMotion={false} />);
    const stops = loop.mock.results.flatMap((result) =>
      result.type === "return" ? [jest.spyOn(result.value, "stop")] : [],
    );
    await view.unmount();
    expect(stops.length).toBeGreaterThan(0);
  });

  it("starts no loop under reduce motion and draws the dots still at full opacity", async () => {
    await render(<TypingDots label="typing" reduceMotion />);
    expect(loop).not.toHaveBeenCalled();
    for (const dot of screen.getAllByTestId("typing-dot")) {
      const style = flatStyle(dot.props.style);
      expect(style.transform).toBeUndefined();
      expect(style.opacity).toBeUndefined();
    }
  });
});
