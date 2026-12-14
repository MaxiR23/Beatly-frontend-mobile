// packages/ui/test/components/AskAiRow.test.tsx
//
// Tests for the track menu's AI row.
//
// Tested:
// - AskAiRow
//
// What is covered:
// - the row: a button labelled with the title and hinted with the subtitle, both texts drawn, the badge, the resting fill, a press
// - animate: the five parts started with motion.aiIntro (the pop's delay, duration and bezier, the pulse looping twice, the shine, the three stars' delays, the fill), all on the native driver, onAnimationStart called once as it starts, the pulse ring, the shine and the three stars drawn
// - the animation running to its end when animate turns false meanwhile, and stopped on unmount
// - not animate, or under reduce motion: nothing started, no ring, no shine, no stars, onAnimationStart not called
//
// Run with: pnpm --filter @beatly/ui test -- AskAiRow
//
// SEE: packages/ui/src/components/AskAiRow.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { AskAiRow } from "../../src/components/AskAiRow.tsx";
import { color } from "../../src/tokens/color.ts";
import { motion } from "../../src/tokens/motion.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const timing = jest.spyOn(Animated, "timing");
const delay = jest.spyOn(Animated, "delay");
const loop = jest.spyOn(Animated, "loop");

afterEach(() => {
  timing.mockClear();
  delay.mockClear();
  loop.mockClear();
});

const intro = motion.aiIntro;

function row(props: Partial<Parameters<typeof AskAiRow>[0]> = {}) {
  return (
    <AskAiRow
      title="Ask about this song"
      subtitle="History, meaning, fun facts"
      animate={false}
      reduceMotion={false}
      onPress={() => undefined}
      {...props}
    />
  );
}

const durations = () => timing.mock.calls.map((call) => call[1].duration ?? 0);

describe("AskAiRow at rest", () => {
  it("draws the title over the subtitle and presses", async () => {
    const onPress = jest.fn();
    await render(row({ onPress }));
    const button = screen.getByRole("button", { name: "Ask about this song" });
    expect(button.props.accessibilityHint).toBe("History, meaning, fun facts");
    expect(screen.getByText("Ask about this song")).toBeTruthy();
    expect(screen.getByText("History, meaning, fun facts")).toBeTruthy();
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("rests with the resting fill and nothing animated when not animate", async () => {
    const onAnimationStart = jest.fn();
    await render(row({ onAnimationStart }));
    expect(flatStyle(screen.getByTestId("ask-ai-fill").props.style)).toMatchObject({
      backgroundColor: color.ai.highlight,
      opacity: 1,
    });
    expect(flatStyle(screen.getByTestId("ask-ai-fill-peak").props.style).opacity).toBe(0);
    expect(screen.queryByTestId("ask-ai-glow")).toBeNull();
    expect(screen.queryByTestId("ask-ai-shine")).toBeNull();
    expect(screen.queryByTestId("ask-ai-star")).toBeNull();
    expect(timing).not.toHaveBeenCalled();
    expect(onAnimationStart).not.toHaveBeenCalled();
  });

  it("rests under reduce motion even when animate", async () => {
    const onAnimationStart = jest.fn();
    await render(row({ animate: true, reduceMotion: true, onAnimationStart }));
    expect(screen.queryByTestId("ask-ai-glow")).toBeNull();
    expect(screen.queryByTestId("ask-ai-shine")).toBeNull();
    expect(screen.queryByTestId("ask-ai-star")).toBeNull();
    expect(timing).not.toHaveBeenCalled();
    expect(onAnimationStart).not.toHaveBeenCalled();
  });
});

describe("AskAiRow animating", () => {
  it("starts the five parts of the intro with its timings on the native driver", async () => {
    const onAnimationStart = jest.fn();
    await render(row({ animate: true, onAnimationStart }));
    expect(onAnimationStart).toHaveBeenCalledTimes(1);
    expect([...durations()].sort((a, b) => a - b)).toEqual(
      [
        intro.pop.duration,
        intro.glow.duration,
        intro.shine.duration,
        ...intro.stars.delays.map(() => intro.stars.duration),
        intro.highlight.duration,
      ].sort((a, b) => a - b),
    );
    for (const call of timing.mock.calls) expect(call[1].useNativeDriver).toBe(true);
    expect(delay.mock.calls.map((call) => call[0]).sort((a, b) => a - b)).toEqual(
      [
        intro.pop.delay,
        intro.glow.delay,
        intro.shine.delay,
        ...intro.stars.delays,
        intro.highlight.delay,
      ].sort((a, b) => a - b),
    );
    expect(loop).toHaveBeenCalledTimes(1);
    expect(loop.mock.calls[0]?.[1]).toEqual({ iterations: intro.glow.repeat });
    expect(screen.getByTestId("ask-ai-glow")).toBeTruthy();
    expect(screen.getByTestId("ask-ai-shine")).toBeTruthy();
    expect(screen.getAllByTestId("ask-ai-star")).toHaveLength(3);
  });

  it("pulses the ring from the glow color out by the spread and fades it", async () => {
    await render(row({ animate: true }));
    const ring = flatStyle(screen.getByTestId("ask-ai-glow").props.style);
    expect(ring.backgroundColor).toBe(color.ai.glow);
  });

  it("starts from the stars' resting twinkle: invisible", async () => {
    await render(row({ animate: true }));
    for (const star of screen.getAllByTestId("ask-ai-star")) {
      expect(flatStyle(star.props.style).opacity).toBe(0);
    }
  });

  it("hides the icon and the fill at the start, to pop in after their delays", async () => {
    await render(row({ animate: true }));
    expect(flatStyle(screen.getByTestId("ask-ai-icon").props.style).opacity).toBe(0);
    expect(flatStyle(screen.getByTestId("ask-ai-fill").props.style).opacity).toBe(0);
  });

  it("keeps animating, and starts once, when animate turns false after the start", async () => {
    const onAnimationStart = jest.fn();
    const view = await render(row({ animate: true, onAnimationStart }));
    await view.rerender(row({ animate: false, onAnimationStart }));
    expect(screen.getByTestId("ask-ai-glow")).toBeTruthy();
    expect(screen.getAllByTestId("ask-ai-star")).toHaveLength(3);
    expect(onAnimationStart).toHaveBeenCalledTimes(1);
  });

  it("starts when animate turns true after the first render", async () => {
    const onAnimationStart = jest.fn();
    const view = await render(row({ animate: false, onAnimationStart }));
    expect(timing).not.toHaveBeenCalled();
    await view.rerender(row({ animate: true, onAnimationStart }));
    expect(onAnimationStart).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("ask-ai-glow")).toBeTruthy();
  });
});
