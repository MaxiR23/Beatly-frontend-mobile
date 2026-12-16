// packages/ui/test/components/SaveButton.test.tsx
//
// Tests for the SaveButton.
//
// Tested:
// - SaveButton
//
// What is covered:
// - idle: the label, a press calls onPress
// - saving: pressing is ignored, the state is busy, and the spinner appears only after motion.aiHistory.spinnerDelay (a save shorter than that never draws it)
// - done: the accent fill fades in, the check is drawn over motion.aiHistory.check.duration and onDone is called once when the run ends
// - done under reduce motion: the check's container fades in instead, and onDone still runs once
// - a stopped run (unmounted) never calls onDone
//
// Run with: pnpm --filter @beatly/ui test -- SaveButton
//
// SEE: packages/ui/src/components/SaveButton.tsx

import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { SaveButton } from "../../src/components/SaveButton.tsx";
import { color } from "../../src/tokens/color.ts";
import { motion } from "../../src/tokens/motion.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const timing = jest.spyOn(Animated, "timing");
const hidden = { includeHiddenElements: true };

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  timing.mockClear();
  jest.clearAllTimers();
  jest.useRealTimers();
});

const button = (
  state: "idle" | "saving" | "done",
  { onPress = jest.fn(), onDone = jest.fn(), reduceMotion = false } = {},
) => (
  <SaveButton
    label="Save"
    doneLabel="Saved"
    state={state}
    onPress={onPress}
    onDone={onDone}
    reduceMotion={reduceMotion}
  />
);

async function advance(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe("SaveButton", () => {
  it("draws the label and calls onPress while idle", async () => {
    const onPress = jest.fn();
    await render(button("idle", { onPress }));
    expect(screen.getByText("Save")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("ignores presses and is busy while saving", async () => {
    const onPress = jest.fn();
    await render(button("saving", { onPress }));
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeBusy();
    await fireEvent.press(save);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("draws no spinner when the save ends before motion.aiHistory.spinnerDelay", async () => {
    const { rerender } = await render(button("saving"));
    await advance(motion.aiHistory.spinnerDelay - 50);
    expect(screen.queryByTestId("tick-spinner", hidden)).toBeNull();
    await rerender(button("done"));
    await advance(motion.aiHistory.spinnerDelay + 50);
    expect(screen.queryByTestId("tick-spinner", hidden)).toBeNull();
  });

  it("draws the inverse spinner after motion.aiHistory.spinnerDelay", async () => {
    await render(button("saving"));
    expect(screen.queryByTestId("tick-spinner", hidden)).toBeNull();
    await advance(motion.aiHistory.spinnerDelay + 50);
    expect(screen.getByTestId("tick-spinner", hidden)).toBeTruthy();
    for (const tick of screen.getAllByTestId("tick-spinner-tick", hidden)) {
      expect(flatStyle(tick.props.style).backgroundColor).toBe(color.text.inverse);
    }
    expect(screen.queryByText("Save")).toBeNull();
  });

  it("fades the accent fill in, draws the check and calls onDone once when it ends", async () => {
    const onDone = jest.fn();
    await render(button("done", { onDone }));
    const configs = timing.mock.calls.map((call) => call[1]);
    expect(configs).toContainEqual(
      expect.objectContaining({ duration: motion.duration.fast, useNativeDriver: true }),
    );
    expect(configs).toContainEqual(
      expect.objectContaining({
        toValue: 1,
        duration: motion.aiHistory.check.duration,
        useNativeDriver: false,
      }),
    );
    expect(flatStyle(screen.getByTestId("save-button-done", hidden).props.style)).toMatchObject({
      backgroundColor: color.ai.accent,
    });
    expect(screen.getByRole("button", { name: "Saved" })).toBeDisabled();
    expect(onDone).not.toHaveBeenCalled();
    await advance(motion.aiHistory.check.duration + 50);
    expect(onDone).toHaveBeenCalledTimes(1);
    await advance(1000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("fades the check's container in under reduce motion and still calls onDone once", async () => {
    const onDone = jest.fn();
    await render(button("done", { onDone, reduceMotion: true }));
    const configs = timing.mock.calls.map((call) => call[1]);
    expect(configs).toContainEqual(
      expect.objectContaining({
        toValue: 1,
        duration: motion.aiHistory.check.duration,
        useNativeDriver: true,
      }),
    );
    expect(configs.every((config) => config.useNativeDriver)).toBe(true);
    await advance(motion.aiHistory.check.duration + 50);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("never calls onDone when it unmounts during the draw", async () => {
    const onDone = jest.fn();
    const { unmount } = await render(button("done", { onDone }));
    await unmount();
    await advance(motion.aiHistory.check.duration + 50);
    expect(onDone).not.toHaveBeenCalled();
  });
});
