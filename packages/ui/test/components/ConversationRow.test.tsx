// packages/ui/test/components/ConversationRow.test.tsx
//
// Tests for the ConversationRow.
//
// Tested:
// - ConversationRow
//
// What is covered:
// - the title on one line, the meta, the icon box at layout.rowIconBox, the pin only when pinned, the trailing slot
// - the open conversation: the color.surface.control fill, the color.ai.focus border and the selected accessibility state; a row at rest keeps a color.overlay.clear border
// - selection mode: the check circle (ring, filled and checked when selected), a checkbox role with its checked state, the trailing slot hidden
// - long press and the longpress accessibility action both call onLongPress
// - the pin pop and the arrival: they start when pinned goes from false to true on the mounted row, not at mount and not when unpinning; under reduce motion no scale or rise, only fades
// - the title flash: one motion.aiHistory.flash run per new value, none at mount
//
// Run with: pnpm --filter @beatly/ui test -- ConversationRow
//
// SEE: packages/ui/src/components/ConversationRow.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { ConversationRow } from "../../src/components/ConversationRow.tsx";
import { Text } from "../../src/components/Text.tsx";
import { border } from "../../src/tokens/border.ts";
import { color } from "../../src/tokens/color.ts";
import { motion } from "../../src/tokens/motion.ts";
import { layout } from "../../src/tokens/spacing.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const timing = jest.spyOn(Animated, "timing");

afterEach(() => {
  timing.mockClear();
});

interface Overrides {
  pinned?: boolean;
  current?: boolean;
  selecting?: boolean;
  selected?: boolean;
  flash?: number;
  reduceMotion?: boolean;
  onLongPress?: () => void;
  onPress?: () => void;
}

const row = (o: Overrides = {}) => (
  <ConversationRow
    title="Songs for the road"
    meta="Today · 10:30 · Playlist"
    icon="listMusic"
    pinned={o.pinned ?? false}
    current={o.current ?? false}
    selecting={o.selecting ?? false}
    selected={o.selected ?? false}
    accessibilityLabel="Songs for the road, Today"
    selectLabel="Select"
    onPress={o.onPress ?? jest.fn()}
    onLongPress={o.onLongPress ?? jest.fn()}
    trailing={<Text>options</Text>}
    flash={o.flash}
    reduceMotion={o.reduceMotion ?? false}
  />
);

const hidden = { includeHiddenElements: true };
const runs = (duration: number) =>
  timing.mock.calls.filter((call) => call[1].duration === duration);

describe("ConversationRow", () => {
  it("draws the title, the meta, the icon box and the trailing slot, and no pin unpinned", async () => {
    await render(row());
    expect(screen.getAllByText("Songs for the road", hidden).length).toBeGreaterThan(0);
    expect(screen.getByText("Today · 10:30 · Playlist")).toBeTruthy();
    expect(screen.getByText("options")).toBeTruthy();
    expect(screen.queryByTestId("conversation-row-pin", hidden)).toBeNull();
    expect(screen.getAllByText("Songs for the road", hidden)[0]?.props.numberOfLines).toBe(1);
    expect(flatStyle(screen.getByTestId("conversation-row").props.style).borderColor).toBe(
      color.overlay.clear,
    );
  });

  it("draws the pin when pinned, with no run at mount", async () => {
    await render(row({ pinned: true }));
    expect(screen.getByTestId("conversation-row-pin", hidden)).toBeTruthy();
    expect(timing).not.toHaveBeenCalled();
  });

  it("marks the open conversation with the fill, the focus border and the selected state", async () => {
    await render(row({ current: true }));
    expect(flatStyle(screen.getByTestId("conversation-row").props.style)).toMatchObject({
      backgroundColor: color.surface.control,
      borderColor: color.ai.focus,
      borderWidth: border.width,
    });
    expect(screen.getByRole("button", { name: "Songs for the road, Today" })).toBeSelected();
  });

  it("draws the check circle in selection mode, as a checkbox, without the trailing slot", async () => {
    await render(row({ selecting: true }));
    expect(screen.getByTestId("conversation-row-check", hidden)).toBeTruthy();
    expect(screen.queryByText("options")).toBeNull();
    const box = screen.getByRole("checkbox", { name: "Songs for the road, Today" });
    expect(box).not.toBeChecked();
    expect(
      flatStyle(screen.getByTestId("conversation-row-check", hidden).props.style),
    ).toMatchObject({
      borderColor: color.text.disabled,
    });
  });

  it("fills the check circle and checks the box when selected", async () => {
    await render(row({ selecting: true, selected: true }));
    expect(screen.getByRole("checkbox", { name: "Songs for the road, Today" })).toBeChecked();
    expect(
      flatStyle(screen.getByTestId("conversation-row-check", hidden).props.style),
    ).toMatchObject({
      backgroundColor: color.accent.primary,
    });
    expect(flatStyle(screen.getByTestId("conversation-row").props.style).backgroundColor).toBe(
      color.surface.control,
    );
  });

  it("pops the check circle in from motion.enterScale over motion.duration.base", async () => {
    await render(row({ selecting: true }));
    expect(runs(motion.duration.base)).toHaveLength(1);
    expect(runs(motion.duration.base)[0]?.[1]).toMatchObject({ toValue: 1, useNativeDriver: true });
  });

  it("calls onLongPress on a long press and on the longpress accessibility action", async () => {
    const onLongPress = jest.fn();
    await render(row({ onLongPress }));
    const button = screen.getByRole("button", { name: "Songs for the road, Today" });
    expect(button.props.accessibilityActions).toEqual([{ name: "longpress", label: "Select" }]);
    await fireEvent(button, "longPress");
    await fireEvent(button, "accessibilityAction", { nativeEvent: { actionName: "longpress" } });
    expect(onLongPress).toHaveBeenCalledTimes(2);
  });

  it("calls onPress", async () => {
    const onPress = jest.fn();
    await render(row({ onPress }));
    await fireEvent.press(screen.getByRole("button", { name: "Songs for the road, Today" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("plays the pin pop and the arrival when pinned turns true on the mounted row", async () => {
    const { rerender } = await render(row());
    await rerender(row({ pinned: true }));
    expect(runs(motion.aiHistory.pinPop.duration)).toHaveLength(1);
    expect(runs(motion.aiHistory.arrive.duration)).toHaveLength(1);
    expect(runs(motion.aiHistory.pinPop.duration)[0]?.[1]).toMatchObject({
      toValue: 1,
      useNativeDriver: true,
    });
    expect(flatStyle(screen.getByTestId("conversation-row").props.style).transform).toEqual([
      { translateY: -motion.aiHistory.arrive.offset },
    ]);
    expect(flatStyle(screen.getByTestId("conversation-row").props.style).opacity).toBe(0);
    expect(
      flatStyle(screen.getByTestId("conversation-row-pin", hidden).props.style).transform,
    ).toEqual([{ scale: motion.aiHistory.pinPop.scales[0] }]);
  });

  it("plays nothing when the row unpins", async () => {
    const { rerender } = await render(row({ pinned: true }));
    await rerender(row());
    expect(timing).not.toHaveBeenCalled();
  });

  it("only fades under reduce motion when it pins", async () => {
    const { rerender } = await render(row({ reduceMotion: true }));
    await rerender(row({ pinned: true, reduceMotion: true }));
    expect(runs(motion.aiHistory.arrive.duration)).toHaveLength(1);
    expect(flatStyle(screen.getByTestId("conversation-row").props.style).transform).toEqual([]);
    expect(
      flatStyle(screen.getByTestId("conversation-row-pin", hidden).props.style).transform,
    ).toBeUndefined();
  });

  it("plays one flash run per new flash value and none at mount", async () => {
    const { rerender } = await render(row({ flash: 0 }));
    expect(runs(motion.aiHistory.flash)).toHaveLength(0);
    await rerender(row({ flash: 1 }));
    expect(runs(motion.aiHistory.flash)).toHaveLength(1);
    expect(runs(motion.aiHistory.flash)[0]?.[1]).toMatchObject({
      toValue: 0,
      useNativeDriver: true,
    });
    await rerender(row({ flash: 1 }));
    expect(runs(motion.aiHistory.flash)).toHaveLength(1);
    await rerender(row({ flash: 2 }));
    expect(runs(motion.aiHistory.flash)).toHaveLength(2);
  });

  it("starts the flash at full opacity in the same commit", async () => {
    const { rerender } = await render(row({ flash: 0 }));
    await rerender(row({ flash: 1 }));
    expect(
      flatStyle(screen.getByTestId("conversation-row-flash", hidden).props.style).opacity,
    ).toBe(1);
  });

  it("sizes the icon box with layout.rowIconBox", async () => {
    await render(row());
    const nodes = JSON.stringify(screen.toJSON());
    expect(nodes).toContain(`"width":${String(layout.rowIconBox)}`);
  });
});
