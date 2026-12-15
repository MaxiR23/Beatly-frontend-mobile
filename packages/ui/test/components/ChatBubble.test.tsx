// packages/ui/test/components/ChatBubble.test.tsx
//
// Tests for the ChatBubble.
//
// Tested:
// - ChatBubble
//
// What is covered:
// - it is filled with color.surface.bubble, radius.bubble on every corner (no per-corner radius), aligned to the end and at most layout.bubbleShare.user wide
// - enter: one timing over motion.aiChat.grow.duration on the native driver, starting at opacity 0 and scale motion.aiChat.grow.from from the bottom right corner
// - without enter: no timing, at rest
// - reduce motion: an opacity-only timing over motion.duration.base and no scale
// - enter turning false after mount and re-rendering: one timing, never stopped by the flip
// - a reduce motion flip during the run, either way, stops it and draws the bubble at rest, without a second timing
// - an effect remount inside StrictMode draws the bubble at rest with no second timing
//
// Run with: pnpm --filter @beatly/ui test -- ChatBubble
//
// SEE: packages/ui/src/components/ChatBubble.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { StrictMode } from "react";
import { Animated } from "react-native";

import { ChatBubble } from "../../src/components/ChatBubble.tsx";
import { Text } from "../../src/components/Text.tsx";
import { color } from "../../src/tokens/color.ts";
import { motion } from "../../src/tokens/motion.ts";
import { radius } from "../../src/tokens/radius.ts";
import { layout } from "../../src/tokens/spacing.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const timing = jest.spyOn(Animated, "timing");

afterEach(() => {
  timing.mockClear();
});

const bubble = (enter: boolean, reduceMotion = false) => (
  <ChatBubble enter={enter} reduceMotion={reduceMotion} testID="bubble">
    <Text>hello</Text>
  </ChatBubble>
);

describe("ChatBubble", () => {
  it("is the bubble fill with radius.bubble on every corner, at the end and capped in width", async () => {
    await render(bubble(false));
    const style = flatStyle(screen.getByTestId("bubble").props.style);
    expect(style.backgroundColor).toBe(color.surface.bubble);
    expect(style.borderRadius).toBe(radius.bubble);
    expect(style.borderBottomRightRadius).toBeUndefined();
    expect(style.alignSelf).toBe("flex-end");
    expect(style.maxWidth).toBe(`${String(layout.bubbleShare.user * 100)}%`);
    expect(screen.getByText("hello")).toBeTruthy();
  });

  it("grows from the bottom right corner on enter", async () => {
    await render(bubble(true));
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0]?.[1]).toMatchObject({
      toValue: 1,
      duration: motion.aiChat.grow.duration,
      useNativeDriver: true,
    });
    const style = flatStyle(screen.getByTestId("bubble").props.style);
    expect(style.opacity).toBe(0);
    expect(style.transform).toEqual([{ scale: motion.aiChat.grow.from }]);
    expect(style.transformOrigin).toBe("bottom right");
  });

  it("is at rest from the first frame without enter", async () => {
    await render(bubble(false));
    expect(timing).not.toHaveBeenCalled();
    const style = flatStyle(screen.getByTestId("bubble").props.style);
    expect(style.opacity).toBeUndefined();
    expect(style.transform).toBeUndefined();
  });

  it("only fades over motion.duration.base under reduce motion", async () => {
    await render(bubble(true, true));
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0]?.[1]).toMatchObject({
      duration: motion.duration.base,
      useNativeDriver: true,
    });
    const style = flatStyle(screen.getByTestId("bubble").props.style);
    expect(style.opacity).toBe(0);
    expect(style.transform).toBeUndefined();
  });

  it("is not stopped nor replayed when enter turns false", async () => {
    const { rerender } = await render(bubble(true));
    const run = timing.mock.results[0]?.value as Animated.CompositeAnimation;
    const stop = jest.spyOn(run, "stop");
    await rerender(bubble(false));
    await rerender(bubble(false));
    expect(stop).not.toHaveBeenCalled();
    expect(timing).toHaveBeenCalledTimes(1);
  });

  it("stops the run and draws at rest when reduce motion turns on during it", async () => {
    const { rerender } = await render(bubble(true));
    const run = timing.mock.results[0]?.value as Animated.CompositeAnimation;
    const stop = jest.spyOn(run, "stop");
    await rerender(bubble(true, true));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledTimes(1);
  });

  it("draws at rest with one timing when reduce motion turns off during the fade", async () => {
    const { rerender } = await render(bubble(true, true));
    const run = timing.mock.results[0]?.value as Animated.CompositeAnimation;
    const stop = jest.spyOn(run, "stop");
    await rerender(bubble(true, false));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledTimes(1);
    // The run's value drives the native opacity and scale; 1 is at rest.
    expect(Number(JSON.stringify(timing.mock.calls[0]?.[0]))).toBe(1);
  });

  it("draws at rest with no second timing when an effect remounts inside StrictMode", async () => {
    await render(<StrictMode>{bubble(true)}</StrictMode>);
    expect(timing).toHaveBeenCalledTimes(1);
    // The run's value drives the native opacity and scale; 1 is at rest.
    expect(Number(JSON.stringify(timing.mock.calls[0]?.[0]))).toBe(1);
  });
});
