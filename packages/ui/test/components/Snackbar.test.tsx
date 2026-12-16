// packages/ui/test/components/Snackbar.test.tsx
//
// Tests for the Snackbar.
//
// Tested:
// - Snackbar
//
// What is covered:
// - the message and the action drawn, the action calling onPress
// - the entrance (motion.aiHistory.snackbar) and the timer line: a linear scaleX run over the duration on the native driver
// - reduce motion: no rise, the line is an opacity run
// - iOS announces the message and the focus goes to the action only when a screen reader is on
// - Android: the inverse surface with extra-small corners, no announcement call
//
// Run with: pnpm --filter @beatly/ui test -- Snackbar
//
// SEE: packages/ui/src/components/Snackbar.tsx

import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated, Platform } from "react-native";

import { Snackbar } from "../../src/components/Snackbar.tsx";
import { color } from "../../src/tokens/color.ts";
import { motion } from "../../src/tokens/motion.ts";
import { radius } from "../../src/tokens/radius.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

interface ReactNativeView {
  View: unknown;
}

jest.mock("expo-glass-effect", () => {
  const { View } = jest.requireActual<ReactNativeView>("react-native");
  return {
    GlassView: View,
    isLiquidGlassAvailable: () => false,
    isGlassEffectAPIAvailable: () => false,
  };
});

const timing = jest.spyOn(Animated, "timing");
const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
const screenReader = jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled");
const sendEvent = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");

beforeEach(() => {
  screenReader.mockResolvedValue(false);
});

afterEach(() => {
  Platform.OS = "ios";
  timing.mockClear();
  announce.mockClear();
  sendEvent.mockClear();
});

const snackbar = (onPress = jest.fn(), reduceMotion = false) => (
  <Snackbar
    message="Conversation deleted"
    action={{ label: "Undo", onPress }}
    duration={motion.aiHistory.undo}
    reduceMotion={reduceMotion}
  />
);

describe("Snackbar", () => {
  it("draws the message and an action that calls onPress", async () => {
    const onPress = jest.fn();
    await render(snackbar(onPress));
    expect(screen.getByText("Conversation deleted")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Undo" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("snackbar").props.accessibilityRole).toBe("alert");
    expect(screen.getByTestId("snackbar").props.accessibilityLiveRegion).toBe("polite");
  });

  it("enters over the snackbar duration and empties its line linearly over the undo window", async () => {
    await render(snackbar());
    const configs = timing.mock.calls.map((call) => call[1]);
    expect(configs).toContainEqual(
      expect.objectContaining({
        toValue: 1,
        duration: motion.aiHistory.snackbar.duration,
        useNativeDriver: true,
      }),
    );
    expect(configs).toContainEqual(
      expect.objectContaining({
        toValue: 0,
        duration: motion.aiHistory.undo,
        useNativeDriver: true,
      }),
    );
    expect(flatStyle(screen.getByTestId("snackbar").props.style).transform).toEqual([
      { translateY: motion.aiHistory.snackbar.offset },
    ]);
    expect(flatStyle(screen.getByTestId("snackbar-line").props.style).transform).toEqual([
      { scaleX: 1 },
    ]);
  });

  it("does not rise and fades its line under reduce motion", async () => {
    await render(snackbar(jest.fn(), true));
    expect(flatStyle(screen.getByTestId("snackbar").props.style).transform).toEqual([]);
    const line = flatStyle(screen.getByTestId("snackbar-line").props.style);
    expect(line.transform).toBeUndefined();
    expect(line).toHaveProperty("opacity");
  });

  it("announces the message on iOS and not on Android", async () => {
    await render(snackbar());
    expect(announce).toHaveBeenCalledWith("Conversation deleted");
    announce.mockClear();
    Platform.OS = "android";
    await render(snackbar());
    expect(announce).not.toHaveBeenCalled();
  });

  it("sends the focus to the action when a screen reader is on", async () => {
    screenReader.mockResolvedValue(true);
    await act(async () => {
      await render(snackbar());
    });
    expect(sendEvent).toHaveBeenCalledWith(expect.anything(), "focus");
  });

  it("sends no focus when no screen reader is on", async () => {
    await act(async () => {
      await render(snackbar());
    });
    expect(sendEvent).not.toHaveBeenCalled();
  });

  it("draws the Android inverse surface with extra-small corners", async () => {
    Platform.OS = "android";
    await render(snackbar());
    const message = screen.getByText("Conversation deleted");
    expect(flatStyle(message.props.style).color).toBe(color.text.inverse);
    const json = JSON.stringify(screen.toJSON());
    expect(json).toContain(color.surface.inverse);
    expect(json).toContain(`"borderRadius":${String(radius.xs)}`);
  });
});
