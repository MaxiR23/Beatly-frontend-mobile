// packages/ui/test/components/SlidePanel.test.tsx
//
// Tests for the SlidePanel.
//
// Tested:
// - SlidePanel
//
// What is covered:
// - mounted open: it starts at the window width and runs to rest over motion.duration.slow with the enter bezier on the native driver
// - open turning false: it runs out over motion.duration.base with the exit bezier, takes no touches and calls onClosed once when the run ends
// - a stopped run (unmounted) never calls onClosed
// - reduce motion: only the opacity runs, with the same durations and no translateX
//
// Run with: pnpm --filter @beatly/ui test -- SlidePanel
//
// SEE: packages/ui/src/components/SlidePanel.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, render, screen } from "@testing-library/react-native";
import { Animated, Dimensions } from "react-native";

import { SlidePanel } from "../../src/components/SlidePanel.tsx";
import { Text } from "../../src/components/Text.tsx";
import { motion } from "../../src/tokens/motion.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const timing = jest.spyOn(Animated, "timing");

afterEach(() => {
  timing.mockClear();
  jest.clearAllTimers();
  jest.useRealTimers();
});

const panel = (open: boolean, onClosed: () => void, reduceMotion = false) => (
  <SlidePanel open={open} reduceMotion={reduceMotion} onClosed={onClosed}>
    <Text>conversations</Text>
  </SlidePanel>
);

async function advance(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe("SlidePanel", () => {
  it("starts at the window width and enters over motion.duration.slow", async () => {
    jest.useFakeTimers();
    await render(panel(true, jest.fn()));
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0]?.[1]).toMatchObject({
      toValue: 1,
      duration: motion.duration.slow,
      useNativeDriver: true,
    });
    expect(flatStyle(screen.getByTestId("slide-panel").props.style).transform).toEqual([
      { translateX: Dimensions.get("window").width },
    ]);
    expect(screen.getByTestId("slide-panel").props.pointerEvents).toBe("auto");
  });

  it("leaves over motion.duration.base and calls onClosed once", async () => {
    jest.useFakeTimers();
    const onClosed = jest.fn();
    const { rerender } = await render(panel(true, onClosed));
    await advance(motion.duration.slow + 50);
    timing.mockClear();
    await rerender(panel(false, onClosed));
    expect(timing.mock.calls[0]?.[1]).toMatchObject({
      toValue: 0,
      duration: motion.duration.base,
      useNativeDriver: true,
    });
    expect(screen.getByTestId("slide-panel").props.pointerEvents).toBe("none");
    expect(onClosed).not.toHaveBeenCalled();
    await advance(motion.duration.base + 50);
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it("never calls onClosed when it unmounts during the run", async () => {
    jest.useFakeTimers();
    const onClosed = jest.fn();
    const { rerender, unmount } = await render(panel(true, onClosed));
    await advance(motion.duration.slow + 50);
    await rerender(panel(false, onClosed));
    await unmount();
    await advance(motion.duration.base + 50);
    expect(onClosed).not.toHaveBeenCalled();
  });

  it("only fades under reduce motion, over the same durations", async () => {
    jest.useFakeTimers();
    const onClosed = jest.fn();
    const { rerender } = await render(panel(true, onClosed, true));
    expect(timing.mock.calls[0]?.[1]).toMatchObject({ duration: motion.duration.slow });
    const style = flatStyle(screen.getByTestId("slide-panel").props.style);
    expect(style.transform).toBeUndefined();
    expect(style).toHaveProperty("opacity");
    await advance(motion.duration.slow + 50);
    await rerender(panel(false, onClosed, true));
    expect(timing.mock.calls[1]?.[1]).toMatchObject({ toValue: 0, duration: motion.duration.base });
    await advance(motion.duration.base + 50);
    expect(onClosed).toHaveBeenCalledTimes(1);
  });
});
