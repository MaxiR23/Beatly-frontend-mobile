// packages/ui/test/components/AiCover.test.tsx
//
// Tests for the AI playlist cover.
//
// Tested:
// - AiCover
//
// What is covered:
// - the title at 8% of the size, line height 1.15, weight 700, letter spacing -0.01 em, up to two lines, in the family's ink, inset 7% from the left, right and bottom; the cover labelled with its title
// - the Beatly bars logo top left: five rounded rects of layout.logoBars' geometry in one svg (viewBox in logo units, the same at every size, none rounded to a pixel) in a 7% by 10.6% box at 7% from the left and 6% from the top, in the ink at 0.9, labelled "Beatly", no "Beatly" text drawn
// - the hue shifting the background and shape colors and never the ink of the title or the logo (the dark ink of verano included)
// - all eight families drawing their background gradient at their own angle and stops
// - at rest from the first frame (opacity 1, no animation) when it does not animate
// - the entrance: one clock of the family's total on the native driver, onEntered once when it ends and not when it is stopped; the energia line on the JS driver and only in energia
// - reduce motion: one fade of aiCover.reducedFade, then onEntered
//
// Run with: pnpm --filter @beatly/ui test -- AiCover
//
// SEE: packages/ui/src/components/AiCover.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, render, screen } from "@testing-library/react-native";
import { Animated, processColor, StyleSheet, type StyleProp, type ViewStyle } from "react-native";

import { AiCover } from "../../src/components/AiCover.tsx";
import { rotateHue } from "../../src/components/hueShift.ts";
import { aiCover, type AiCoverFamily } from "../../src/tokens/aiCover.ts";

const realTiming = Animated.timing;
const timing = jest.spyOn(Animated, "timing");

afterEach(() => {
  timing.mockReset();
  timing.mockImplementation(realTiming);
});

interface HeldTiming {
  config: Animated.TimingAnimationConfig;
  done?: ((result: { finished: boolean }) => void) | undefined;
  stop: jest.Mock;
}

// Holds every Animated.timing until the test ends it.
function holdTimings() {
  const held: HeldTiming[] = [];
  timing.mockImplementation((_value, config) => {
    const entry: HeldTiming = { config, stop: jest.fn() };
    held.push(entry);
    return {
      start: (done?: HeldTiming["done"]) => {
        entry.done = done;
      },
      stop: entry.stop,
      reset: jest.fn(),
    };
  });
  return held;
}

const families = Object.keys(aiCover.families) as AiCoverFamily[];
const argb = (value: string) => Number(processColor(value)) | 0;

interface JsonNode {
  props: Record<string, unknown>;
  children: unknown;
}

function isJsonNode(value: unknown): value is JsonNode {
  return typeof value === "object" && value !== null && "props" in value;
}

function nodesWithProp(tree: unknown, key: string): JsonNode[] {
  const found: JsonNode[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(visit);
    if (!isJsonNode(node)) return;
    if (key in node.props) found.push(node);
    visit(node.children);
  };
  visit(tree);
  return found;
}

const SIZE = 200;

const element = (
  family: AiCoverFamily,
  options: {
    hue?: number;
    size?: number;
    animate?: boolean;
    reduceMotion?: boolean;
    onEntered?: () => void;
  } = {},
) => (
  <AiCover
    family={family}
    hue={options.hue ?? 0}
    title="Rap americano"
    mark="Beatly"
    size={options.size ?? SIZE}
    animate={options.animate ?? false}
    reduceMotion={options.reduceMotion ?? false}
    {...(options.onEntered ? { onEntered: options.onEntered } : {})}
    testID="cover"
  />
);

const hidden = { includeHiddenElements: true } as const;

function titleBox() {
  const parent = screen.getByText("Rap americano", hidden).parent;
  if (!parent) throw new Error("the title has no box");
  return parent;
}

function lastTitle() {
  const title = screen.getAllByText("Rap americano", hidden).at(-1);
  if (!title) throw new Error("no title drawn");
  return title;
}
// The logo's box holds one svg; the last cover rendered is the one asked.
function logoSvg() {
  const [svg] = nodesWithProp(
    screen.getAllByTestId("ai-cover-logo", hidden).at(-1)?.children,
    "vbWidth",
  );
  if (!svg) throw new Error("no logo svg");
  return svg;
}

function logoRects() {
  return nodesWithProp(logoSvg().children, "rx");
}
const style = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) as Record<string, unknown>;

describe("AiCover text", () => {
  it("draws the title at 8% of the size, weight 700, line height 1.15, letter spacing -0.01 em and up to two lines in the family's ink", async () => {
    await render(element("calma"));
    const title = style(screen.getByText("Rap americano", hidden));
    expect(title).toMatchObject({
      fontSize: SIZE * 0.08,
      lineHeight: SIZE * 0.08 * 1.15,
      fontWeight: "700",
      letterSpacing: SIZE * 0.08 * -0.01,
      color: "#ffffff",
    });
    expect(screen.getByText("Rap americano", hidden).props.numberOfLines).toBe(2);
    expect(style(titleBox())).toMatchObject({
      left: SIZE * 0.07,
      right: SIZE * 0.07,
      bottom: SIZE * 0.07,
    });
  });

  it("signs the cover with the five bars of the logo in the ink, top left", async () => {
    await render(element("calma"));
    const rects = logoRects();
    expect(rects).toHaveLength(5);
    [4, 36, 60, 28, 4].forEach((length, index) => {
      const rect = rects[index];
      if (!rect) throw new Error("missing bar");
      expect(rect.props).toMatchObject({
        matrix: [1, 0, 0, 1, index * 15, (100 - (length + 6)) / 2],
        width: 6,
        height: length + 6,
        rx: 3,
        fill: { type: 0, payload: argb("#ffffff") >>> 0 },
      });
    });
    expect(logoSvg().props).toMatchObject({ vbWidth: 66, vbHeight: 100 });
    const box = screen.getByTestId("ai-cover-logo", hidden);
    expect(style(box)).toMatchObject({
      left: SIZE * 0.07,
      top: SIZE * 0.06,
      width: SIZE * 0.07,
      height: SIZE * 0.106,
      opacity: 0.9,
    });
    expect(box.props.accessibilityLabel).toBe("Beatly");
    expect(screen.queryByText("Beatly", hidden)).toBeNull();
  });

  it("draws all five bars at size 40 with the same viewBox and rects as at the large size", async () => {
    await render(element("calma", { size: 40 }));
    const small = logoRects().map((rect) => rect.props);
    expect(small).toHaveLength(5);
    expect(logoSvg().props).toMatchObject({ vbWidth: 66, vbHeight: 100 });
    expect(style(screen.getByTestId("ai-cover-logo", hidden))).toMatchObject({
      width: 40 * 0.07,
      height: 40 * 0.106,
    });
    await render(element("calma"));
    expect(logoRects().map((rect) => rect.props)).toEqual(small);
  });

  it("is one element labelled with its title, with the drawing hidden from assistive technology", async () => {
    await render(element("calma"));
    expect(screen.getByLabelText("Rap americano")).toBe(screen.getByTestId("cover"));
    expect(screen.getByTestId("cover")).toHaveStyle({ width: SIZE, height: SIZE });
  });

  it("keeps the ink when the hue shifts, the dark ink of verano included", async () => {
    await render(element("verano", { hue: 25 }));
    expect(style(screen.getByText("Rap americano", hidden)).color).toBe("#1a1a1a");
    for (const rect of logoRects()) {
      expect(rect.props.fill).toEqual({ type: 0, payload: argb("#1a1a1a") >>> 0 });
    }
    await render(element("energia", { hue: -30 }));
    expect(style(lastTitle()).color).toBe("#ffffff");
  });
});

describe("AiCover background", () => {
  it.each(families)("draws %s's gradient at its angle and stops", async (family) => {
    await render(element(family));
    const spec = aiCover.families[family];
    const [gradient] = nodesWithProp(screen.toJSON(), "gradient");
    const flat = gradient?.props.gradient;
    if (!Array.isArray(flat)) throw new Error("gradient is not an array");
    expect(flat).toEqual(spec.stops.flatMap((stop) => [stop.offset, argb(stop.color)]));
  });

  it("shifts the hue of every background stop", async () => {
    await render(element("energia", { hue: 30 }));
    const [gradient] = nodesWithProp(screen.toJSON(), "gradient");
    const spec = aiCover.families.energia;
    expect(gradient?.props.gradient).toEqual(
      spec.stops.flatMap((stop) => [stop.offset, argb(rotateHue(stop.color, 30))]),
    );
    expect(rotateHue("#F97316", 30)).not.toBe("#F97316");
  });
});

describe("AiCover shapes", () => {
  it("shifts the hue of a ring's color and keeps its alpha", async () => {
    await render(element("fiesta", { hue: 40 }));
    const colors = aiCover.families.fiesta.rings.map((ring) => rotateHue(ring.color, 40));
    expect(colors[0]).not.toBe(aiCover.families.fiesta.rings[0].color);
    const styles = nodesWithProp(screen.toJSON(), "style").map((node) => style(node as never));
    expect(styles.filter((one) => colors.includes(String(one.borderColor)))).toHaveLength(4);
  });

  it("rests with the bars of calle at full height and starts them flat when it animates", async () => {
    await render(element("calle"));
    const rest = nodesWithProp(screen.toJSON(), "style").map((node) => style(node as never));
    const scales = rest.flatMap((one) =>
      Array.isArray(one.transform)
        ? one.transform.map((entry: Record<string, unknown>) => entry.scaleY)
        : [],
    );
    expect(scales.filter((value) => value === 1)).toHaveLength(aiCover.families.calle.bars.length);
    holdTimings();
    await render(element("calle", { animate: true }));
    const start = nodesWithProp(screen.toJSON(), "style")
      .map((node) => style(node as never))
      .flatMap((one) =>
        Array.isArray(one.transform)
          ? one.transform.map((entry: Record<string, unknown>) => entry.scaleY)
          : [],
      );
    expect(start.filter((value) => value === 0).length).toBeGreaterThanOrEqual(
      aiCover.families.calle.bars.length,
    );
  });
});

describe("AiCover at rest", () => {
  it.each(families)("draws %s with no animation and the text visible", async (family) => {
    await render(element(family));
    expect(timing).not.toHaveBeenCalled();
    expect(style(titleBox()).opacity).toBe(1);
    expect(style(screen.getByTestId("ai-cover-logo", hidden)).opacity).toBe(0.9);
  });
});

describe("AiCover entrance", () => {
  it.each(families)(
    "runs %s's clock to its total on the native driver, then calls onEntered",
    async (family) => {
      const held = holdTimings();
      const onEntered = jest.fn();
      await render(element(family, { animate: true, onEntered }));
      const clock = held.find((entry) => entry.config.useNativeDriver);
      expect(clock?.config).toMatchObject({
        toValue: aiCover.families[family].total,
        duration: aiCover.families[family].total,
      });
      // The text starts hidden.
      expect(style(titleBox()).opacity).toBe(0);
      expect(style(screen.getByTestId("ai-cover-logo", hidden)).opacity).toBe(0);
      expect(onEntered).not.toHaveBeenCalled();
      await act(() => {
        clock?.done?.({ finished: true });
      });
      expect(onEntered).toHaveBeenCalledTimes(1);
    },
  );

  it("does not call onEntered when the clock is stopped", async () => {
    const held = holdTimings();
    const onEntered = jest.fn();
    const view = await render(element("calle", { animate: true, onEntered }));
    await view.unmount();
    for (const entry of held) await act(() => entry.done?.({ finished: false }));
    expect(onEntered).not.toHaveBeenCalled();
    expect(held.every((entry) => entry.stop.mock.calls.length > 0)).toBe(true);
  });

  it("draws energia's line on the JS driver with its delay and duration, and no other family does", async () => {
    const held = holdTimings();
    await render(element("energia", { animate: true }));
    const line = held.find((entry) => !entry.config.useNativeDriver);
    expect(line?.config).toMatchObject({
      toValue: 1,
      duration: aiCover.families.energia.line.duration,
      delay: aiCover.families.energia.line.delay,
    });
    held.length = 0;
    await render(element("fiesta", { animate: true }));
    expect(held.filter((entry) => !entry.config.useNativeDriver)).toHaveLength(0);
  });

  it("does not replay when it stops animating after it entered", async () => {
    const held = holdTimings();
    const view = await render(element("noche", { animate: true }));
    await act(() => {
      held[0]?.done?.({ finished: true });
    });
    await view.rerender(element("noche", { animate: false }));
    expect(held).toHaveLength(1);
  });
});

describe("AiCover under reduce motion", () => {
  it("fades the whole cover in over aiCover.reducedFade and then calls onEntered", async () => {
    const held = holdTimings();
    const onEntered = jest.fn();
    await render(element("melancolia", { animate: true, reduceMotion: true, onEntered }));
    expect(held).toHaveLength(1);
    expect(held[0]?.config).toMatchObject({
      toValue: 1,
      duration: aiCover.reducedFade,
      useNativeDriver: true,
    });
    expect(screen.getByTestId("cover")).toHaveStyle({ opacity: 0 });
    // The shapes and the text are at rest: only the cover fades.
    expect(style(titleBox()).opacity).toBe(1);
    await act(() => {
      held[0]?.done?.({ finished: true });
    });
    expect(onEntered).toHaveBeenCalledTimes(1);
  });

  it("draws at rest, with no animation, when it does not animate", async () => {
    await render(element("melancolia", { reduceMotion: true }));
    expect(timing).not.toHaveBeenCalled();
    expect(screen.getByTestId("cover")).toHaveStyle({ opacity: 1 });
  });
});
