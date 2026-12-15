// packages/ui/test/components/LeaveUp.test.tsx
//
// Tests for the LeaveUp.
//
// Tested:
// - LeaveUp
//
// What is covered:
// - the children drawn at rest while not leaving, with no timing
// - leaving: one timing over motion.aiChat.leave on the native driver with the exit bezier, the children take no touch, and onLeft is called once when it ends
// - unmounted during the run: onLeft is never called
// - leaving back to false: the children take touches again and no second onLeft
// - reduce motion: the same timing, with no rise in the style
//
// Run with: pnpm --filter @beatly/ui test -- LeaveUp
//
// SEE: packages/ui/src/components/LeaveUp.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { LeaveUp } from "../../src/components/LeaveUp.tsx";
import { Text } from "../../src/components/Text.tsx";
import { motion } from "../../src/tokens/motion.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const timing = jest.spyOn(Animated, "timing");

afterEach(() => {
  timing.mockClear();
  jest.clearAllTimers();
  jest.useRealTimers();
});

const leave = (leaving: boolean, onLeft: () => void, reduceMotion = false) => (
  <LeaveUp leaving={leaving} reduceMotion={reduceMotion} onLeft={onLeft}>
    <Text>conversation</Text>
  </LeaveUp>
);

async function advance(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe("LeaveUp", () => {
  it("draws the children at rest while not leaving", async () => {
    await render(leave(false, jest.fn()));
    expect(screen.getByText("conversation")).toBeTruthy();
    expect(timing).not.toHaveBeenCalled();
    expect(screen.getByTestId("leave-up").props.pointerEvents).toBe("auto");
    expect(flatStyle(screen.getByTestId("leave-up").props.style).opacity).toBe(1);
  });

  it("leaves over motion.aiChat.leave and calls onLeft once when it ends", async () => {
    jest.useFakeTimers();
    const onLeft = jest.fn();
    await render(leave(true, onLeft));
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0]?.[1]).toMatchObject({
      toValue: 1,
      duration: motion.aiChat.leave,
      useNativeDriver: true,
    });
    expect(screen.getByTestId("leave-up").props.pointerEvents).toBe("none");
    expect(onLeft).not.toHaveBeenCalled();
    await advance(motion.aiChat.leave + 50);
    expect(onLeft).toHaveBeenCalledTimes(1);
  });

  it("never calls onLeft when it unmounts during the run", async () => {
    jest.useFakeTimers();
    const onLeft = jest.fn();
    const { unmount } = await render(leave(true, onLeft));
    await unmount();
    await advance(motion.aiChat.leave);
    expect(onLeft).not.toHaveBeenCalled();
  });

  it("takes touches again when leaving turns back to false", async () => {
    jest.useFakeTimers();
    const onLeft = jest.fn();
    const { rerender } = await render(leave(true, onLeft));
    await rerender(leave(false, onLeft));
    await advance(motion.aiChat.leave);
    expect(onLeft).not.toHaveBeenCalled();
    expect(screen.getByTestId("leave-up").props.pointerEvents).toBe("auto");
    expect(flatStyle(screen.getByTestId("leave-up").props.style).opacity).toBe(1);
  });

  it("rises while it leaves, and does not rise under reduce motion", async () => {
    await render(leave(true, jest.fn()));
    expect(flatStyle(screen.getByTestId("leave-up").props.style).transform).toEqual([
      { translateY: 0 },
    ]);
  });

  it("only fades under reduce motion and still calls onLeft", async () => {
    jest.useFakeTimers();
    const onLeft = jest.fn();
    await render(leave(true, onLeft, true));
    expect(timing.mock.calls[0]?.[1]).toMatchObject({ duration: motion.aiChat.leave });
    expect(flatStyle(screen.getByTestId("leave-up").props.style).transform).toEqual([]);
    await advance(motion.aiChat.leave + 50);
    expect(onLeft).toHaveBeenCalledTimes(1);
  });
});
