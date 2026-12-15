// packages/ui/test/components/WordReveal.test.tsx
//
// Tests for the WordReveal.
//
// Tested:
// - WordReveal
//
// What is covered:
// - at rest without animate: one Text whose only child is the string, typography.body, color.text.primary, maxFontScale, not selectable and with no links
// - animate: one timing of (words - 1) * motion.aiChat.words.stagger + motion.aiChat.words.duration off the native driver; at 0 ms every word is color.surface.base, words move to the end color staggered apart, words at rest are one plain string, and at the end the only child is the plain string
// - the text, spaces and line breaks included, is the same at every step (the wrapping of plain text), and it stays one accessible text
// - a short answer keeps the token stagger and its uncapped total; 26 words end at 1475 ms, 27 are capped to motion.aiChat.words.maxTotal; a 300-word text ends at maxTotal with its last word at color.text.primary and the plain string, and never has more than ceil(duration / shrunk stagger) + 2 children at any sampled time
// - a re-render with new props starts no second timing
// - the end color is color.text.primary
// - reduce motion: no spans, one opacity timing over motion.detailCascade.duration on the native driver; turning it on during the run draws the text at rest and starts no second timing
// - once started, any re-run draws the text at rest and starts nothing: reduce motion turning off after the fade, or during it (the fade ends at 1 and no word clock starts), and an effect remount inside StrictMode (the text is plain and no word is left in color.surface.base)
//
// Run with: pnpm --filter @beatly/ui test -- WordReveal
//
// SEE: packages/ui/src/components/WordReveal.tsx

import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, render, screen } from "@testing-library/react-native";
import { StrictMode } from "react";
import { Animated } from "react-native";

import { mixWithWhite } from "../../src/components/mixWithWhite.ts";
import { WordReveal } from "../../src/components/WordReveal.tsx";
import { color } from "../../src/tokens/color.ts";
import { motion } from "../../src/tokens/motion.ts";
import { maxFontScale, typography } from "../../src/tokens/typography.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const timing = jest.spyOn(Animated, "timing");
const words = motion.aiChat.words;

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  timing.mockClear();
  jest.clearAllTimers();
  jest.useRealTimers();
});

async function advance(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

interface Span {
  text: string;
  color: unknown;
}

// What the one Text draws: its plain strings (color undefined) and its colored spans, in order.
function parts(): Span[] {
  const tree = screen.toJSON();
  const found: Span[] = [];
  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const json = node as { type: string; props: { style?: unknown }; children: unknown };
    if (json.type !== "Text") {
      visit(json.children);
      return;
    }
    const children = (json.children ?? []) as unknown[];
    for (const child of children) {
      if (typeof child === "string") found.push({ text: child, color: undefined });
      else {
        const span = child as { props: { style?: unknown }; children: string[] };
        found.push({ text: span.children.join(""), color: flatStyle(span.props.style).color });
      }
    }
  };
  visit(tree);
  return found;
}

const joined = () =>
  parts()
    .map((part) => part.text)
    .join("");
const reveal = (text: string, animate: boolean, reduceMotion = false) => (
  <WordReveal text={text} animate={animate} reduceMotion={reduceMotion} />
);
const sample = "one two  three\nfour";

describe("WordReveal", () => {
  it("draws the plain string with the body look and no selection or links without animate", async () => {
    await render(reveal(sample, false));
    expect(timing).not.toHaveBeenCalled();
    const node = screen.getByText(sample);
    expect(node.props.children).toBe(sample);
    expect(node.props.selectable).toBeUndefined();
    expect(node.props.dataDetectorType).toBeUndefined();
    expect(node.props.maxFontSizeMultiplier).toBe(maxFontScale);
    const style = flatStyle(node.props.style);
    expect(style.fontSize).toBe(typography.body.fontSize);
    expect(style.color).toBe(color.text.primary);
  });

  it("runs one timing of the whole entrance off the native driver", async () => {
    await render(reveal(sample, true));
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0]?.[1]).toMatchObject({
      toValue: 3 * words.stagger + words.duration,
      duration: 3 * words.stagger + words.duration,
      useNativeDriver: false,
    });
  });

  it("starts with every word in color.surface.base, and keeps the text unchanged at each step", async () => {
    await render(reveal(sample, true));
    expect(
      parts().every((part) => part.color === undefined || part.color === color.surface.base),
    ).toBe(true);
    expect(joined()).toBe(sample);
    for (const ms of [20, 60, 120, 200, 400, 1000]) {
      await advance(ms);
      expect(joined()).toBe(sample);
    }
  });

  it("moves each word to the end color a stagger after the one before, folding the words at rest into one string", async () => {
    await render(reveal(sample, true));
    await advance(words.duration + 20);
    const now = parts();
    expect(now[0]).toEqual({ text: "one ", color: undefined });
    const mid = now.filter((part) => part.color !== undefined && part.color !== color.surface.base);
    expect(mid.length).toBeGreaterThan(0);
    expect(joined()).toBe(sample);
    await advance(2 * words.stagger + 200);
    expect(parts()).toEqual([{ text: sample, color: undefined }]);
  });

  it("ends with the plain string as the only child", async () => {
    await render(reveal(sample, true));
    await advance(3 * words.stagger + words.duration + 100);
    expect(screen.getByText(sample).props.children).toBe(sample);
  });

  it("ends on color.text.primary", () => {
    expect(mixWithWhite(color.surface.base, 1)).toBe(color.text.primary);
  });

  it("is one accessible text at each step", async () => {
    await render(reveal(sample, true));
    expect(screen.getByText(sample)).toBeTruthy();
    await advance(150);
    expect(screen.getByText(sample)).toBeTruthy();
  });

  it("keeps few children at any time for a long text", async () => {
    const long = Array.from({ length: 300 }, (_, k) => `w${String(k)}`).join(" ");
    await render(reveal(long, true));
    const limit = Math.ceil(words.duration / ((words.maxTotal - words.duration) / 299)) + 2;
    for (const ms of [0, 50, 400, 500, 500]) {
      await advance(ms);
      expect(parts().length).toBeLessThanOrEqual(limit);
      expect(joined()).toBe(long);
    }
  });

  const numbered = (n: number) => Array.from({ length: n }, (_, k) => `w${String(k)}`).join(" ");

  it("keeps the token stagger and the uncapped total up to the boundary", async () => {
    await render(reveal(numbered(26), true));
    expect(timing.mock.calls[0]?.[1]).toMatchObject({ toValue: 1475, duration: 1475 });
    await advance(words.stagger + 1);
    // Word 0 is mid fade, word 1 just started: stagger 45 apart.
    const started = parts().filter(
      (part) => part.color !== undefined && part.color !== color.surface.base,
    );
    expect(started.length).toBe(2);
  });

  it("caps the total at maxTotal from 27 words", async () => {
    await render(reveal(numbered(27), true));
    expect(timing.mock.calls[0]?.[1]).toMatchObject({
      toValue: words.maxTotal,
      duration: words.maxTotal,
    });
  });

  it("ends a 300-word answer at 1500 ms with the last word at the end color and the plain string", async () => {
    const long = numbered(300);
    await render(reveal(long, true));
    expect(timing.mock.calls[0]?.[1]).toMatchObject({ toValue: 1500, duration: 1500 });
    await advance(1450);
    const last = parts().find((part) => part.text.startsWith("w299"));
    expect(last?.color).not.toBe(color.text.primary);
    await advance(49);
    const nearEnd = parts().find((part) => part.text.startsWith("w299"));
    expect(nearEnd?.color).not.toBe(color.surface.base);
    await advance(1);
    expect(screen.getByText(long).props.children).toBe(long);
  });

  it("starts no second timing on a re-render", async () => {
    const { rerender } = await render(reveal(sample, true));
    await rerender(reveal(sample, false));
    await rerender(reveal(sample, true));
    expect(timing).toHaveBeenCalledTimes(1);
  });

  it("fades the whole text as one block under reduce motion", async () => {
    await render(reveal(sample, true, true));
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0]?.[1]).toMatchObject({
      toValue: 1,
      duration: motion.detailCascade.duration,
      useNativeDriver: true,
    });
    expect(screen.getByText(sample).props.children).toBe(sample);
  });

  it("draws the text at rest when reduce motion turns on during the run, with no second timing", async () => {
    const { rerender } = await render(reveal(sample, true));
    await advance(100);
    await rerender(reveal(sample, true, true));
    expect(screen.getByText(sample).props.children).toBe(sample);
    await advance(3000);
    expect(timing).toHaveBeenCalledTimes(1);
  });

  it("does not replay the words when reduce motion turns off after the fade ended", async () => {
    const { rerender } = await render(reveal(sample, true, true));
    await advance(motion.detailCascade.duration + 100);
    await rerender(reveal(sample, true, false));
    await advance(3000);
    expect(timing).toHaveBeenCalledTimes(1);
    expect(screen.getByText(sample).props.children).toBe(sample);
  });

  it("draws the text at rest when reduce motion turns off during the fade, with no word clock", async () => {
    const { rerender } = await render(reveal(sample, true, true));
    await rerender(reveal(sample, true, false));
    await advance(3000);
    expect(timing).toHaveBeenCalledTimes(1);
    expect(screen.getByText(sample).props.children).toBe(sample);
    expect(Number(JSON.stringify(timing.mock.calls[0]?.[0]))).toBe(1);
  });

  it("draws the text at rest when an effect remounts inside StrictMode", async () => {
    await render(
      <StrictMode>
        <WordReveal text={sample} animate reduceMotion={false} />
      </StrictMode>,
    );
    expect(screen.getByText(sample).props.children).toBe(sample);
    expect(parts().some((part) => part.color === color.surface.base)).toBe(false);
    await advance(3000);
    expect(screen.getByText(sample).props.children).toBe(sample);
  });
});
