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
// - the entry is typography.field's size with no lineHeight on iOS, and with includeFontPadding false and textAlignVertical center on Android; the box around it is layout.fieldHeight high (layout.fieldHeightAndroid on Android) and the send button has the same height; the side padding is the entry's
// - tone ai: focus runs Animated.timing to 1 over motion.duration.fast off the native driver and the border ends at color.ai.focus, blur goes back to color.surface.border; without tone no timing runs and the border stays
// - tone ai: focus and blur do not re-render the field, and a blur during the focus run stops that run before the next starts
// - a disabled field cannot be edited and sends nothing
// - a send plays the sent text leaving (motion.duration.fast, motion.easing.exit, native driver, translateY to -motion.aiChat.textOut and opacity to 0) and calls onSend once after it, not before; a second press or the keyboard's send key inside the run sends nothing more
// - the entry is back at rest in the render after onSend: once, in a render where the caller already cleared the value, and also when onSend left the value unchanged (a second press then sends again)
// - reduce motion: the sent text only fades
// - the field turning disabled during the leave: no onSend and the entry is back at rest
// - the button gets a new launch (Despega) on each accepted send (a second one after the first leave) and never for a refused one
// - unmounted during the leave: the leave stops and onSend is never called
//
// Run with: pnpm --filter @beatly/ui test -- MessageField
//
// SEE: packages/ui/src/components/MessageField.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Profiler, useState } from "react";
import { Animated, Platform, processColor } from "react-native";

import { MessageField } from "../../src/components/MessageField.tsx";
import { color } from "../../src/tokens/color.ts";
import { motion } from "../../src/tokens/motion.ts";
import { layout, spacing } from "../../src/tokens/spacing.ts";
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
    reduceMotion?: boolean;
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
    reduceMotion={options.reduceMotion ?? false}
    {...(options.tone === undefined ? {} : { tone: options.tone })}
  />
);

// Lets the sent text's leave run to its end.
async function leave() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(motion.duration.fast + 50);
  });
}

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
    jest.useFakeTimers();
    const onSend = jest.fn();
    const { rerender } = await render(element({ value: "play something", onSend }));
    await fireEvent.press(screen.getByRole("button", { name: "Send" }));
    await leave();
    expect(onSend).toHaveBeenCalledTimes(1);
    await rerender(element({ value: "", onSend }));
    await rerender(element({ value: "again", onSend }));
    await fireEvent(screen.getByLabelText("Your question"), "submitEditing");
    await leave();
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

  it("draws the entry (16, no lineHeight) and the send button at the iOS field height", async () => {
    await render(element({ value: "hi" }));
    const entry = flatStyle(screen.getByLabelText("Your question").props.style);
    expect(entry.fontSize).toBe(typography.field.fontSize);
    expect(entry.lineHeight).toBeUndefined();
    expect(entry.paddingHorizontal).toBe(spacing.lg);
    expect(flatStyle(screen.getByTestId("message-field-box").props.style).height).toBe(
      layout.fieldHeight,
    );
    expect(screen.getByRole("button", { name: "Send" })).toHaveStyle({
      width: layout.fieldHeight,
      height: layout.fieldHeight,
    });
  });

  it("draws them at the Android field height on Android, the entry centered without font padding", async () => {
    Platform.OS = "android";
    await render(element({ value: "hi" }));
    const entry = flatStyle(screen.getByLabelText("Your question").props.style);
    expect(entry.includeFontPadding).toBe(false);
    expect(entry.textAlignVertical).toBe("center");
    expect(flatStyle(screen.getByTestId("message-field-box").props.style).height).toBe(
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
    expect(flatStyle(screen.getByTestId("message-field-box").props.style).borderColor).toBe(
      color.surface.border,
    );
  });

  it("with tone ai, focus animates the border to color.ai.focus and blur back", async () => {
    jest.useFakeTimers();
    await render(element({ tone: "ai" }));
    const entry = screen.getByLabelText("Your question");
    const borderOf = () =>
      processColor(flatStyle(screen.getByTestId("message-field-box").props.style).borderColor);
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

  describe("the send", () => {
    const entryStyle = () => flatStyle(screen.getByLabelText("Your question").props.style);
    const sentRun = () =>
      timing.mock.calls.find(
        ([, config]) => config.duration === motion.duration.fast && config.toValue === 1,
      );

    // The value the text leaving drives; its opacity and rise run on the native driver, so the tests read what is done to it.
    const outValue = () => sentRun()?.[0] as Animated.Value;

    it("plays the text leaving and calls onSend once, after it", async () => {
      jest.useFakeTimers();
      const onSend = jest.fn();
      await render(element({ value: "play something", onSend }));
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      expect(sentRun()?.[1]).toMatchObject({
        toValue: 1,
        duration: motion.duration.fast,
        useNativeDriver: true,
      });
      expect(onSend).not.toHaveBeenCalled();
      await leave();
      expect(onSend).toHaveBeenCalledTimes(1);
      expect(entryStyle().transform).toEqual([{ translateY: 0 }]);
    });

    it("ignores a second press and the keyboard's send key inside the run", async () => {
      jest.useFakeTimers();
      const onSend = jest.fn();
      await render(element({ value: "play something", onSend }));
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      await fireEvent(screen.getByLabelText("Your question"), "submitEditing");
      await leave();
      expect(onSend).toHaveBeenCalledTimes(1);
    });

    it("brings the entry back once, in the render where the caller already cleared the value", async () => {
      jest.useFakeTimers();
      // The value of the latest render of the harness, read when the entry is let go.
      const rendered: string[] = [];
      function Harness() {
        const [value, setValue] = useState("play something");
        rendered.push(value);
        return element({
          value,
          onSend: () => {
            setValue("");
          },
        });
      }
      await render(<Harness />);
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      const setValue = jest.spyOn(outValue(), "setValue");
      const valuesAtRelease: (string | undefined)[] = [];
      setValue.mockImplementation(() => {
        valuesAtRelease.push(rendered.at(-1));
      });
      await leave();
      expect(setValue).toHaveBeenCalledTimes(1);
      expect(setValue).toHaveBeenCalledWith(0);
      expect(valuesAtRelease).toEqual([""]);
    });

    it("brings the entry back when onSend leaves the value unchanged", async () => {
      jest.useFakeTimers();
      const onSend = jest.fn();
      await render(element({ value: "play something", onSend }));
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      const setValue = jest.spyOn(outValue(), "setValue");
      await leave();
      expect(onSend).toHaveBeenCalledTimes(1);
      expect(setValue).toHaveBeenCalledWith(0);
      // The latch was released: a second press sends again.
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      await leave();
      expect(onSend).toHaveBeenCalledTimes(2);
    });

    it("only fades the text under reduce motion", async () => {
      jest.useFakeTimers();
      const onSend = jest.fn();
      await render(element({ value: "play something", onSend, reduceMotion: true }));
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      await leave();
      expect(onSend).toHaveBeenCalledTimes(1);
      expect(entryStyle().transform).toEqual([]);
    });

    it("sends nothing and brings the text back when the field turns disabled during the leave", async () => {
      jest.useFakeTimers();
      const onSend = jest.fn();
      const { rerender } = await render(element({ value: "play something", onSend }));
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      await rerender(element({ value: "play something", onSend, disabled: true }));
      const setValue = jest.spyOn(outValue(), "setValue");
      await leave();
      expect(onSend).not.toHaveBeenCalled();
      expect(setValue).toHaveBeenCalledWith(0);
    });

    it("stops the leave and does not send when unmounted during it", async () => {
      jest.useFakeTimers();
      const onSend = jest.fn();
      const { unmount } = await render(element({ value: "play something", onSend }));
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      await unmount();
      await leave();
      expect(onSend).not.toHaveBeenCalled();
    });

    it("gives the button a new launch on each accepted send, none for a refused one", async () => {
      jest.useFakeTimers();
      const onSend = jest.fn();
      const { rerender } = await render(element({ value: "", onSend }));
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      expect(timing).not.toHaveBeenCalled();
      await rerender(element({ value: "one", onSend }));
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      const first = timing.mock.calls.length;
      expect(first).toBeGreaterThan(1);
      const scaleRun = timing.mock.calls.find(
        ([, config]) => config.toValue === motion.aiChat.launch.scale,
      );
      expect(scaleRun?.[1]).toMatchObject({
        duration: motion.aiChat.launch.press * motion.aiChat.launch.peakAt,
        useNativeDriver: true,
      });
      await leave();
      await rerender(element({ value: "", onSend }));
      await rerender(element({ value: "two", onSend }));
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      const scaleRuns = timing.mock.calls.filter(
        ([, config]) => config.toValue === motion.aiChat.launch.scale,
      );
      expect(scaleRuns).toHaveLength(2);
      await leave();
    });

    it("runs no Despega under reduce motion", async () => {
      jest.useFakeTimers();
      await render(element({ value: "one", reduceMotion: true }));
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      expect(
        timing.mock.calls.some(([, config]) => config.toValue === motion.aiChat.launch.scale),
      ).toBe(false);
      await leave();
    });
  });
});
