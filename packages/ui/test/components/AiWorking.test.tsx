// packages/ui/test/components/AiWorking.test.tsx
//
// Tests for the AiWorking.
//
// Tested:
// - AiWorking
//
// What is covered:
// - the spinner: eight ticks in color.ai.accent with the opacity ramp of motion.aiWorking, at icon.size.sm, stepped by a native-driver loop of period / ticks delays
// - the line: one typography.button line with the shine, the band's width and travel from the measured width, its linear looping native-driver timing
// - the phrases: the first, the next every motion.aiWorking.phrase ms, staying on the last
// - reduce motion: no loop, no rotation, no shine, color.text.secondary, phrases still advance
// - accessibility: a progressbar labelled with the current phrase, a polite live region, announced on iOS as it changes
// - unmount clears the phrase timer and stops the loops
//
// Run with: pnpm --filter @beatly/ui test -- AiWorking
//
// SEE: packages/ui/src/components/AiWorking.tsx

import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated, Platform, processColor } from "react-native";

import { AiWorking } from "../../src/components/AiWorking.tsx";
import { color } from "../../src/tokens/color.ts";
import { icon } from "../../src/tokens/icon.ts";
import { motion } from "../../src/tokens/motion.ts";
import { typography } from "../../src/tokens/typography.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const working = motion.aiWorking;
const phrases = ["first", "second", "third"];
const timing = jest.spyOn(Animated, "timing");
const delay = jest.spyOn(Animated, "delay");
const loop = jest.spyOn(Animated, "loop");
const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  Platform.OS = "ios";
  timing.mockClear();
  delay.mockClear();
  loop.mockClear();
  announce.mockClear();
  jest.useRealTimers();
});

const hidden = { includeHiddenElements: true };

async function advance(ms: number) {
  await act(() => {
    jest.advanceTimersByTime(ms);
    return Promise.resolve();
  });
}

const argb = (value: string) => Number(processColor(value)) | 0;

interface JsonNode {
  type?: string;
  props: Record<string, unknown>;
  children: unknown;
}

function nodesOfType(tree: unknown, type: string): JsonNode[] {
  const found: JsonNode[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(visit);
    if (typeof node !== "object" || node === null || !("props" in node)) return;
    const json = node as JsonNode;
    if (json.type === type) found.push(json);
    visit(json.children);
  };
  visit(tree);
  return found;
}

function nodesWithWidth(tree: unknown, width: number): JsonNode[] {
  const found: JsonNode[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(visit);
    if (typeof node !== "object" || node === null || !("props" in node)) return;
    const json = node as JsonNode;
    if (flatStyle(json.props.style).width === width) found.push(json);
    visit(json.children);
  };
  visit(tree);
  return found;
}

describe("AiWorking spinner", () => {
  it("draws eight ticks in the accent with the opacity ramp, at the small icon size", async () => {
    await render(<AiWorking phrases={phrases} reduceMotion={false} />);
    const ticks = screen.getAllByTestId("ai-working-tick", hidden);
    expect(ticks).toHaveLength(working.ticks);
    expect(
      ticks.map((tick) => Math.round(Number(flatStyle(tick.props.style).opacity) * 100) / 100),
    ).toEqual([0.15, 0.27, 0.39, 0.51, 0.64, 0.76, 0.88, 1]);
    for (const tick of ticks) {
      expect(flatStyle(tick.props.style).backgroundColor).toBe(color.ai.accent);
    }
    expect(flatStyle(screen.getByTestId("ai-working-spinner", hidden).props.style)).toMatchObject({
      width: icon.size.sm,
      height: icon.size.sm,
    });
  });

  it("steps one tick every period / ticks ms in a native-driver loop", async () => {
    await render(<AiWorking phrases={phrases} reduceMotion={false} />);
    const steps = delay.mock.calls.filter((call) => call[0] === working.period / working.ticks);
    expect(steps).toHaveLength(working.ticks);
    expect(timing.mock.calls.filter((call) => call[1].duration === 0)).toHaveLength(working.ticks);
    for (const call of timing.mock.calls.filter((entry) => entry[1].duration === 0)) {
      expect(call[1].useNativeDriver).toBe(true);
    }
    expect(loop).toHaveBeenCalledTimes(2);
    expect(
      flatStyle(screen.getByTestId("ai-working-spinner", hidden).props.style).transform,
    ).toHaveLength(1);
  });
});

describe("AiWorking line", () => {
  it("draws one typography.button line under the shine mask", async () => {
    await render(<AiWorking phrases={phrases} reduceMotion={false} />);
    const lines = screen.getAllByText("first", hidden);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line.props.numberOfLines).toBe(1);
      expect(flatStyle(line.props.style)).toMatchObject({
        fontSize: typography.button.fontSize,
        fontWeight: typography.button.fontWeight,
      });
    }
    expect(screen.getByTestId("ai-working-shine", hidden)).toBeTruthy();
  });

  it("sizes the band to its share of the line and runs a linear native-driver loop", async () => {
    await render(<AiWorking phrases={phrases} reduceMotion={false} />);
    const shineTiming = timing.mock.calls.find(
      (call) => call[1].duration === working.shine.duration,
    );
    expect(shineTiming?.[1]).toMatchObject({ toValue: 1, useNativeDriver: true });
    expect(shineTiming?.[1].easing?.(0.3)).toBe(0.3);
    const line = screen.getAllByText("first", hidden)[0]?.parent?.parent;
    expect(line).toBeTruthy();
    if (line === null || line === undefined) return;
    await fireEvent(line, "layout", { nativeEvent: { layout: { width: 200, height: 20 } } });
    const bands = nodesWithWidth(screen.toJSON(), working.shine.bandShare * 200);
    expect(bands).toHaveLength(1);
    const transform = flatStyle(bands[0]?.props.style).transform as { translateX: number }[];
    expect(transform[0]?.translateX).toBe(working.shine.from * 200);
    const [gradient] = nodesOfType(bands[0], "RNSVGLinearGradient");
    expect(gradient?.props.gradient).toEqual([
      0,
      argb(color.ai.workingText),
      0.5,
      argb(color.ai.workingTextPeak),
      1,
      argb(color.ai.workingText),
    ]);
  });
});

describe("AiWorking phrases", () => {
  it("advances every phrase interval and stays on the last", async () => {
    const setTimer = jest.spyOn(globalThis, "setTimeout");
    await render(<AiWorking phrases={phrases} reduceMotion={false} />);
    expect(screen.getByLabelText("first")).toBeTruthy();
    await advance(working.phrase);
    expect(screen.getByLabelText("second")).toBeTruthy();
    await advance(working.phrase);
    expect(screen.getByLabelText("third")).toBeTruthy();
    await advance(working.phrase * 10);
    expect(screen.getByLabelText("third")).toBeTruthy();
    expect(setTimer.mock.calls.filter((call) => call[1] === working.phrase)).toHaveLength(2);
  });
});

describe("AiWorking under reduce motion", () => {
  it("rests: no loop, no rotation, no shine, the secondary color, phrases still advance", async () => {
    await render(<AiWorking phrases={phrases} reduceMotion />);
    expect(loop).not.toHaveBeenCalled();
    expect(
      flatStyle(screen.getByTestId("ai-working-spinner", hidden).props.style).transform,
    ).toBeUndefined();
    expect(screen.queryByTestId("ai-working-shine", hidden)).toBeNull();
    expect(flatStyle(screen.getByText("first", hidden).props.style).color).toBe(
      color.text.secondary,
    );
    await advance(working.phrase);
    expect(screen.getByText("second", hidden)).toBeTruthy();
  });
});

describe("AiWorking accessibility", () => {
  it("is a polite progressbar labelled with the phrase, announced on iOS as it changes", async () => {
    await render(<AiWorking phrases={phrases} reduceMotion={false} />);
    const root = screen.getByTestId("ai-working");
    expect(root.props).toMatchObject({
      accessibilityRole: "progressbar",
      accessibilityLabel: "first",
      accessibilityLiveRegion: "polite",
    });
    await advance(working.phrase);
    expect(screen.getByTestId("ai-working").props.accessibilityLabel).toBe("second");
    expect(announce.mock.calls.map((call) => call[0])).toEqual(["first", "second"]);
  });

  it("does not announce on Android, the live region does", async () => {
    Platform.OS = "android";
    await render(<AiWorking phrases={phrases} reduceMotion={false} />);
    expect(announce).not.toHaveBeenCalled();
  });
});

describe("AiWorking unmount", () => {
  it("clears the phrase timer", async () => {
    const setTimer = jest.spyOn(globalThis, "setTimeout");
    const clearTimer = jest.spyOn(globalThis, "clearTimeout");
    const view = await render(<AiWorking phrases={phrases} reduceMotion />);
    const index = setTimer.mock.calls.findIndex((call) => call[1] === working.phrase);
    const timer = setTimer.mock.results[index]?.value;
    expect(timer).toBeDefined();
    await view.unmount();
    expect(clearTimer).toHaveBeenCalledWith(timer as number);
  });

  it("stops both animation loops without reduce motion", async () => {
    const view = await render(<AiWorking phrases={phrases} reduceMotion={false} />);
    expect(loop).toHaveBeenCalledTimes(2);
    const stops = loop.mock.results.map((result) =>
      jest.spyOn(result.value as Animated.CompositeAnimation, "stop"),
    );
    await view.unmount();
    for (const stop of stops) expect(stop).toHaveBeenCalledTimes(1);
  });
});
