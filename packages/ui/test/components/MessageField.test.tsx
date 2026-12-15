// packages/ui/test/components/MessageField.test.tsx
//
// Tests for the MessageField.
//
// Tested:
// - MessageField
//
// What is covered:
// - the entry under its hidden label with its placeholder, the text it is given and the length cap
// - the send button: off while the trimmed text is empty or the field is disabled, sends when pressed, and the keyboard's send key sends the same way
// - the entry is typography.field and layout.fieldHeight high (layout.fieldHeightAndroid on Android) and the send button has the same height
// - tone ai: focus runs Animated.timing to 1 over motion.duration.fast off the native driver and the border ends at color.ai.focus, blur goes back to color.surface.border; without tone no timing runs and the border stays
// - tone ai: focus and blur do not re-render the field, and a blur during the focus run stops that run before the next starts
// - a disabled field cannot be edited and sends nothing
//
// Run with: pnpm --filter @beatly/ui test -- MessageField
//
// SEE: packages/ui/src/components/MessageField.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Profiler } from "react";
import { Animated, Platform, processColor } from "react-native";

import { MessageField } from "../../src/components/MessageField.tsx";
import { color } from "../../src/tokens/color.ts";
import { motion } from "../../src/tokens/motion.ts";
import { layout } from "../../src/tokens/spacing.ts";
import { typography } from "../../src/tokens/typography.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const timing = jest.spyOn(Animated, "timing");

afterEach(() => {
  Platform.OS = "ios";
  timing.mockClear();
  jest.clearAllTimers();
  jest.useRealTimers();
});

const element = (
  options: {
    value?: string;
    disabled?: boolean;
    onSend?: () => void;
    onChangeText?: () => void;
    tone?: "ai";
  } = {},
) => (
  <MessageField
    label="Your question"
    sendLabel="Send"
    placeholder="Ask"
    value={options.value ?? ""}
    onChangeText={options.onChangeText ?? jest.fn()}
    onSend={options.onSend ?? jest.fn()}
    maxLength={500}
    disabled={options.disabled ?? false}
    {...(options.tone === undefined ? {} : { tone: options.tone })}
  />
);

describe("MessageField", () => {
  it("draws the entry under its label with the placeholder and the length cap", async () => {
    await render(element({ value: "hi" }));
    const field = screen.getByLabelText("Your question");
    expect(field.props.placeholder).toBe("Ask");
    expect(field.props.maxLength).toBe(500);
    expect(field.props.value).toBe("hi");
  });

  it("reports the typed text", async () => {
    const onChangeText = jest.fn();
    await render(element({ onChangeText }));
    await fireEvent.changeText(screen.getByLabelText("Your question"), "hello");
    expect(onChangeText).toHaveBeenCalledWith("hello");
  });

  it("keeps the send button off while the trimmed text is empty", async () => {
    const onSend = jest.fn();
    await render(element({ value: "   ", onSend }));
    const button = screen.getByRole("button", { name: "Send" });
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(button);
    await fireEvent(screen.getByLabelText("Your question"), "submitEditing");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("sends from the button and from the keyboard's send key", async () => {
    const onSend = jest.fn();
    await render(element({ value: "play something", onSend }));
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    await fireEvent(screen.getByLabelText("Your question"), "submitEditing");
    expect(onSend).toHaveBeenCalledTimes(2);
  });

  it("sends nothing and cannot be edited while disabled", async () => {
    const onSend = jest.fn();
    await render(element({ value: "play something", onSend, disabled: true }));
    expect(screen.getByLabelText("Your question").props.editable).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    await fireEvent(screen.getByLabelText("Your question"), "submitEditing");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("draws the entry and the send button at the iOS field height with typography.field", async () => {
    await render(element({ value: "hi" }));
    const entry = flatStyle(screen.getByLabelText("Your question").props.style);
    expect(entry.fontSize).toBe(typography.field.fontSize);
    expect(entry.height).toBe(layout.fieldHeight);
    expect(screen.getByRole("button", { name: "Send" })).toHaveStyle({
      width: layout.fieldHeight,
      height: layout.fieldHeight,
    });
  });

  it("draws them at the Android field height on Android", async () => {
    Platform.OS = "android";
    await render(element({ value: "hi" }));
    expect(flatStyle(screen.getByLabelText("Your question").props.style).height).toBe(
      layout.fieldHeightAndroid,
    );
    expect(screen.getByRole("button", { name: "Send" })).toHaveStyle({
      height: layout.fieldHeightAndroid,
    });
  });

  it("without a tone, focus starts no animation and the border stays", async () => {
    await render(element());
    const entry = screen.getByLabelText("Your question");
    await fireEvent(entry, "focus");
    expect(timing).not.toHaveBeenCalled();
    expect(flatStyle(entry.props.style).borderColor).toBe(color.surface.border);
  });

  it("with tone ai, focus animates the border to color.ai.focus and blur back", async () => {
    jest.useFakeTimers();
    await render(element({ tone: "ai" }));
    const entry = screen.getByLabelText("Your question");
    const borderOf = () =>
      processColor(flatStyle(screen.getByLabelText("Your question").props.style).borderColor);
    expect(borderOf()).toBe(processColor(color.surface.border));
    await fireEvent(entry, "focus");
    expect(timing).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        toValue: 1,
        duration: motion.duration.fast,
        useNativeDriver: false,
      }),
    );
    await act(async () => {
      await jest.advanceTimersByTimeAsync(motion.duration.fast + 50);
    });
    expect(borderOf()).toBe(processColor(color.ai.focus));
    await fireEvent(entry, "blur");
    expect(timing).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 0, useNativeDriver: false }),
    );
    await act(async () => {
      await jest.advanceTimersByTimeAsync(motion.duration.fast + 50);
    });
    expect(borderOf()).toBe(processColor(color.surface.border));
  });

  it("with tone ai, focus and blur do not re-render the field", async () => {
    jest.useFakeTimers();
    const onRender = jest.fn();
    await render(
      <Profiler id="field" onRender={onRender}>
        {element({ tone: "ai" })}
      </Profiler>,
    );
    const entry = screen.getByLabelText("Your question");
    const before = onRender.mock.calls.length;
    await fireEvent(entry, "focus");
    await fireEvent(entry, "blur");
    expect(onRender).toHaveBeenCalledTimes(before);
  });

  it("with tone ai, a blur during the focus run stops it before the next starts", async () => {
    jest.useFakeTimers();
    await render(element({ tone: "ai" }));
    const entry = screen.getByLabelText("Your question");
    await fireEvent(entry, "focus");
    const focusRun = timing.mock.results[0]?.value as Animated.CompositeAnimation;
    const stopFocusRun = jest.spyOn(focusRun, "stop");
    await fireEvent(entry, "blur");
    expect(timing).toHaveBeenCalledTimes(2);
    expect(stopFocusRun).toHaveBeenCalledTimes(1);
  });
});
