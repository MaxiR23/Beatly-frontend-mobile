// packages/ui/test/components/IconButton.test.tsx
//
// Tests for the IconButton.
//
// Tested:
// - IconButton
//
// What is covered:
// - the plain default, the primary variant box, the primaryCompact variant, the disabled state, the selected toggle states and their glyph tone, the busy indicator, the press
// - the glyph size by default, by variant and by iconSize, and the filled glyph
// - the narrow button: layout.iconButtonNarrow wide at the control height
// - the field button: squared to layout.fieldHeight on iOS and layout.fieldHeightAndroid on Android; without it the box stays layout.controlHeight
// - androidPress fade: on Android no ripple and the fade while pressed; without it the round ripple
// - launch (Despega): the first render plays nothing, each new value plays the press scale (motion.aiChat.launch.scale, press split at peakAt) and the arrow (up and out, a jump below, back) on the native driver, a repeated value plays nothing, reduce motion plays nothing, and without launch no timing is created
//
// Run with: pnpm --filter @beatly/ui test -- IconButton
//
// SEE: packages/ui/src/components/IconButton.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Animated, Platform } from "react-native";

import { IconButton } from "../../src/components/IconButton.tsx";
import { color } from "../../src/tokens/color.ts";
import { icon } from "../../src/tokens/icon.ts";
import { motion } from "../../src/tokens/motion.ts";
import { radius } from "../../src/tokens/radius.ts";
import { layout } from "../../src/tokens/spacing.ts";

interface JsonNode {
  props: Record<string, unknown>;
  children: unknown;
}

function isJsonNode(value: unknown): value is JsonNode {
  return typeof value === "object" && value !== null && "props" in value;
}

// Collects, from the rendered tree, every svg root (an icon glyph), in order.
function glyphs(tree: unknown): JsonNode[] {
  const found: JsonNode[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(visit);
    if (!isJsonNode(node)) return;
    if ("xmlns" in node.props) found.push(node);
    visit(node.children);
  };
  visit(tree);
  return found;
}

const grant = {
  nativeEvent: { touches: [], pageX: 0, pageY: 0, timestamp: 0 },
  persist: () => undefined,
  currentTarget: 1,
};

const timing = jest.spyOn(Animated, "timing");

describe("IconButton", () => {
  afterEach(() => {
    Platform.OS = "ios";
    timing.mockClear();
  });

  it("androidPress fade on Android draws no ripple and fades while pressed", async () => {
    Platform.OS = "android";
    await render(
      <IconButton icon="x" accessibilityLabel="Fade" androidPress="fade" onPress={jest.fn()} />,
    );
    const button = screen.getByRole("button", { name: "Fade" });
    expect(button.props.nativeForegroundAndroid).toBeUndefined();
    expect(button).not.toHaveStyle({ overflow: "hidden" });
    await fireEvent(button, "responderGrant", grant);
    expect(screen.getByRole("button", { name: "Fade" })).toHaveStyle({
      opacity: motion.pressOpacity,
    });
  });

  it("without androidPress keeps the round ripple", async () => {
    Platform.OS = "android";
    await render(<IconButton icon="x" accessibilityLabel="Ripple" onPress={jest.fn()} />);
    const button = screen.getByRole("button", { name: "Ripple" });
    expect(button.props.nativeForegroundAndroid).toMatchObject({ type: "RippleAndroid" });
    expect(button).toHaveStyle({ overflow: "hidden", borderRadius: radius.full });
  });

  it("draws the plain default at the control height with no state", async () => {
    await render(<IconButton icon="x" accessibilityLabel="Close" onPress={jest.fn()} />);
    const button = screen.getByRole("button", { name: "Close" });
    expect(button).toHaveStyle({ width: layout.controlHeight, height: layout.controlHeight });
    expect(button.props.accessibilityState).toEqual({});
  });

  it("draws a narrow button at the control height", async () => {
    await render(<IconButton icon="x" accessibilityLabel="Narrow" narrow onPress={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Narrow" })).toHaveStyle({
      width: layout.iconButtonNarrow,
      height: layout.controlHeight,
    });
    expect(layout.iconButtonNarrow).toBeLessThan(layout.controlHeight);
  });

  it("draws the primary variant as an accent circle of the play button size", async () => {
    await render(
      <IconButton icon="play" accessibilityLabel="Play" variant="primary" onPress={jest.fn()} />,
    );
    expect(screen.getByRole("button", { name: "Play" })).toHaveStyle({
      width: layout.playButton,
      height: layout.playButton,
      borderRadius: radius.full,
      backgroundColor: color.accent.primary,
    });
  });

  it("draws primaryCompact as a control-height accent circle with an inverse lg glyph", async () => {
    await render(
      <IconButton
        icon="play"
        accessibilityLabel="Play"
        variant="primaryCompact"
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Play" })).toHaveStyle({
      width: layout.controlHeight,
      height: layout.controlHeight,
      borderRadius: radius.full,
      backgroundColor: color.accent.primary,
    });
    const [glyph] = glyphs(screen.toJSON());
    expect(glyph?.props).toMatchObject({
      width: icon.size.lg,
      stroke: color.text.inverse,
    });
  });

  it("draws the disabled state, its glyph in the disabled tone and ignores presses", async () => {
    const onPress = jest.fn();
    await render(<IconButton icon="x" accessibilityLabel="Close" disabled onPress={onPress} />);
    const button = screen.getByRole("button", { name: "Close" });
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
    expect(glyphs(screen.toJSON())[0]?.props.stroke).toBe(color.text.disabled);
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("draws a disabled accent variant on the control surface", async () => {
    await render(
      <IconButton
        icon="play"
        accessibilityLabel="Play"
        variant="primaryCompact"
        disabled
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Play" })).toHaveStyle({
      backgroundColor: color.surface.control,
    });
    expect(glyphs(screen.toJSON())[0]?.props.stroke).toBe(color.text.disabled);
  });

  it("sets the selected state for a toggle, on and off", async () => {
    const view = await render(
      <IconButton icon="shuffle" accessibilityLabel="Shuffle" selected onPress={jest.fn()} />,
    );
    expect(screen.getByRole("button", { name: "Shuffle" }).props.accessibilityState).toEqual({
      selected: true,
    });
    expect(glyphs(screen.toJSON())[0]?.props.stroke).toBe(color.text.primary);
    await view.rerender(
      <IconButton
        icon="shuffle"
        accessibilityLabel="Shuffle"
        selected={false}
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Shuffle" }).props.accessibilityState).toEqual({
      selected: false,
    });
    expect(glyphs(screen.toJSON())[0]?.props.stroke).toBe(color.text.secondary);
  });

  it("draws the glyph at the given icon size, filled", async () => {
    await render(
      <IconButton
        icon="skipBack"
        iconSize="md"
        filled
        accessibilityLabel="Previous"
        onPress={jest.fn()}
      />,
    );
    const [glyph] = glyphs(screen.toJSON());
    expect(glyph?.props).toMatchObject({
      width: icon.size.md,
      height: icon.size.md,
      fill: color.text.primary,
      stroke: color.text.primary,
    });
  });

  it("draws the glyph unfilled by default", async () => {
    await render(<IconButton icon="x" accessibilityLabel="Close" onPress={jest.fn()} />);
    expect(glyphs(screen.toJSON())[0]?.props.fill).toBe("none");
  });

  it("keeps the large glyph by default and the extra-large one for primary", async () => {
    const view = await render(
      <IconButton icon="x" accessibilityLabel="Close" onPress={jest.fn()} />,
    );
    expect(glyphs(screen.toJSON())[0]?.props.width).toBe(icon.size.lg);
    await view.rerender(
      <IconButton icon="play" accessibilityLabel="Play" variant="primary" onPress={jest.fn()} />,
    );
    expect(glyphs(screen.toJSON())[0]?.props.width).toBe(icon.size.xl);
  });

  it("draws an activity indicator and the busy state instead of the glyph", async () => {
    await render(<IconButton icon="play" accessibilityLabel="Play" busy onPress={jest.fn()} />);
    const button = screen.getByRole("button", { name: "Play" });
    expect(button.props.accessibilityState).toEqual({ busy: true });
    expect(screen.getByTestId("icon-button-busy")).toBeTruthy();
  });

  it("calls onPress", async () => {
    const onPress = jest.fn();
    await render(<IconButton icon="x" accessibilityLabel="Close" onPress={onPress} />);
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("squares the box to the text field's height with field", async () => {
    await render(<IconButton icon="x" accessibilityLabel="Clear" field onPress={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Clear" })).toHaveStyle({
      width: layout.fieldHeight,
      height: layout.fieldHeight,
    });
  });

  it("squares the box to the Android field height with field on Android", async () => {
    Platform.OS = "android";
    await render(<IconButton icon="x" accessibilityLabel="Clear" field onPress={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Clear" })).toHaveStyle({
      width: layout.fieldHeightAndroid,
      height: layout.fieldHeightAndroid,
    });
  });

  describe("launch", () => {
    const launch = motion.aiChat.launch;
    const button = (value?: number, reduceMotion = false) => (
      <IconButton
        icon="arrowUp"
        accessibilityLabel="Send"
        onPress={jest.fn()}
        {...(value === undefined ? {} : { launch: value })}
        reduceMotion={reduceMotion}
      />
    );
    const durations = () => timing.mock.calls.map(([, config]) => config.duration);
    const targets = () => timing.mock.calls.map(([, config]) => config.toValue);

    it("plays nothing at mount, and nothing without launch", async () => {
      await render(button(0));
      expect(timing).not.toHaveBeenCalled();
    });

    it("plays the press and the arrow on a new value, on the native driver", async () => {
      const { rerender } = await render(button(0));
      await rerender(button(1));
      expect(targets()).toEqual([launch.scale, 1, -launch.travel, launch.travel, 0]);
      expect(durations()).toEqual([
        launch.press * launch.peakAt,
        launch.press * (1 - launch.peakAt),
        motion.duration.slow * launch.turnAt,
        0,
        motion.duration.slow * (1 - launch.turnAt),
      ]);
      for (const [, config] of timing.mock.calls) expect(config.useNativeDriver).toBe(true);
    });

    it("plays nothing when the value repeats", async () => {
      const { rerender } = await render(button(3));
      await rerender(button(3));
      expect(timing).not.toHaveBeenCalled();
    });

    it("plays nothing under reduce motion", async () => {
      const { rerender } = await render(button(0, true));
      await rerender(button(1, true));
      expect(timing).not.toHaveBeenCalled();
    });

    it("still presses while it plays", async () => {
      const onPress = jest.fn();
      await render(
        <IconButton icon="arrowUp" accessibilityLabel="Send" onPress={onPress} launch={0} />,
      );
      await fireEvent.press(screen.getByRole("button", { name: "Send" }));
      expect(onPress).toHaveBeenCalledTimes(1);
    });
  });
});
