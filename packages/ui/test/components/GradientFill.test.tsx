// packages/ui/test/components/GradientFill.test.tsx
//
// Tests for the GradientFill.
//
// Tested:
// - GradientFill
//
// What is covered:
// - the stop colors and offsets for two and three colors, the gradient direction,
//   the stop alpha taken from the color (a transparent stop stays transparent),
//   one color at explicit offsets and opacities, the opacity scaled by the color's own alpha
// - a linear gradient at a CSS angle (the line through the center, the colors at their offsets)
// - a radial gradient: centered and reaching the corner by default, with its own center and radii, a transparent end keeping alpha 0
// - LogoBars: five rounded rects of layout.logoBars' geometry in one viewBox in logo units, the color as the fill
// - StrokePath: the path, round caps and joins, and the dash offset following the progress
//
// Run with: pnpm --filter @beatly/ui test -- GradientFill
//
// SEE: packages/ui/src/components/GradientFill.tsx

import { describe, expect, it } from "@jest/globals";
import { act, render, screen } from "@testing-library/react-native";
import { processColor } from "react-native";

import { Animated } from "react-native";

import { GradientFill, LogoBars, StrokePath } from "../../src/components/GradientFill.tsx";
import { color } from "../../src/tokens/color.ts";

interface JsonNode {
  props: Record<string, unknown>;
  children: unknown;
}

function isJsonNode(value: unknown): value is JsonNode {
  return typeof value === "object" && value !== null && "props" in value;
}

// Collects, from the rendered tree, every node whose props include the given key.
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

// The svg renderer stores the gradient as [offset, color, ...] with signed ARGB colors.
const argb = (color: string) => Number(processColor(color)) | 0;

describe("GradientFill", () => {
  it("draws two stops at offsets 0 and 1 on a diagonal", async () => {
    await render(<GradientFill colors={["#112233", "#445566"]} direction="diagonal" />);
    const [gradient] = nodesWithProp(screen.toJSON(), "gradient");
    expect(gradient?.props.gradient).toEqual([0, argb("#112233"), 1, argb("#445566")]);
    expect(gradient?.props).toMatchObject({ x1: "0", y1: "0", x2: "1", y2: "1" });
  });

  it("draws three stops at offsets 0, 0.5 and 1 on a vertical", async () => {
    await render(<GradientFill colors={["#112233", "#445566", "#778899"]} direction="vertical" />);
    const [gradient] = nodesWithProp(screen.toJSON(), "gradient");
    expect(gradient?.props.gradient).toEqual([
      0,
      argb("#112233"),
      0.5,
      argb("#445566"),
      1,
      argb("#778899"),
    ]);
    expect(gradient?.props).toMatchObject({ x1: "0", y1: "0", x2: "0", y2: "1" });
  });

  it("keeps the alpha of a transparent stop and leaves opaque stops opaque", async () => {
    await render(
      <GradientFill
        colors={[color.overlay.clear, color.overlay.clear, color.surface.base]}
        direction="vertical"
      />,
    );
    const [gradient] = nodesWithProp(screen.toJSON(), "gradient");
    const flat = gradient?.props.gradient;
    if (!Array.isArray(flat)) throw new Error("gradient is not an array");
    const alphaAt = (i: number) => (Number(flat[i]) >>> 24) & 0xff;
    expect([flat[0], flat[2], flat[4]]).toEqual([0, 0.5, 1]);
    expect([alphaAt(1), alphaAt(3), alphaAt(5)]).toEqual([0, 0, 255]);
  });

  it("draws one color at the given offsets and opacities", async () => {
    await render(
      <GradientFill
        direction="vertical"
        color="#112233"
        stops={[
          { offset: 0, opacity: 1 },
          { offset: 0.3, opacity: 0.5 },
          { offset: 1, opacity: 0 },
        ]}
      />,
    );
    const [gradient] = nodesWithProp(screen.toJSON(), "gradient");
    const flat = gradient?.props.gradient;
    if (!Array.isArray(flat)) throw new Error("gradient is not an array");
    expect([flat[0], flat[2], flat[4]]).toEqual([0, 0.3, 1]);
    const rgb = argb("#112233") & 0xffffff;
    expect([1, 3, 5].map((i) => Number(flat[i]) & 0xffffff)).toEqual([rgb, rgb, rgb]);
    expect([1, 3, 5].map((i) => (Number(flat[i]) >>> 24) & 0xff)).toEqual([255, 128, 0]);
    expect(gradient?.props).toMatchObject({ x2: "0", y2: "1" });
  });

  it("scales the stop opacity by the color's own alpha", async () => {
    await render(
      <GradientFill
        direction="vertical"
        color="rgba(255, 255, 255, 0.5)"
        stops={[
          { offset: 0, opacity: 1 },
          { offset: 1, opacity: 0.5 },
        ]}
      />,
    );
    const [gradient] = nodesWithProp(screen.toJSON(), "gradient");
    const flat = gradient?.props.gradient;
    if (!Array.isArray(flat)) throw new Error("gradient is not an array");
    expect([1, 3].map((i) => (Number(flat[i]) >>> 24) & 0xff)).toEqual([
      Math.round(0.5 * 255),
      Math.round(0.25 * 255),
    ]);
  });
});

describe("GradientFill at an angle", () => {
  it("draws the line of 135 degrees corner to corner", async () => {
    await render(
      <GradientFill
        angle={135}
        colorStops={[
          { color: "#112233", offset: 0 },
          { color: "#445566", offset: 0.55 },
          { color: "#778899", offset: 1 },
        ]}
      />,
    );
    const [diagonal] = nodesWithProp(screen.toJSON(), "gradient");
    expect(diagonal?.props).toMatchObject({ x1: 0, y1: 0, x2: 1, y2: 1 });
    expect(diagonal?.props.gradient).toEqual([
      0,
      argb("#112233"),
      0.55,
      argb("#445566"),
      1,
      argb("#778899"),
    ]);
  });

  it("draws the line of 180 degrees top to bottom", async () => {
    await render(
      <GradientFill
        angle={180}
        colorStops={[
          { color: "#112233", offset: 0 },
          { color: "#445566", offset: 1 },
        ]}
      />,
    );
    const [gradient] = nodesWithProp(screen.toJSON(), "gradient");
    expect(gradient?.props).toMatchObject({ x1: 0.5, y1: 0, x2: 0.5, y2: 1 });
  });

  it("tilts the line for 160 degrees, ending lower than it starts and right of the center", async () => {
    await render(
      <GradientFill
        angle={160}
        colorStops={[
          { color: "#112233", offset: 0 },
          { color: "#445566", offset: 1 },
        ]}
      />,
    );
    const [gradient] = nodesWithProp(screen.toJSON(), "gradient");
    const [x1, y1, x2, y2] = ["x1", "y1", "x2", "y2"].map((key) => Number(gradient?.props[key]));
    if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) {
      throw new Error("the gradient has no line");
    }
    expect(y1).toBeLessThan(0.1);
    expect(y2).toBeGreaterThan(0.9);
    expect(x2).toBeGreaterThan(0.5);
    expect(x1 + x2).toBeCloseTo(1, 3);
    expect(y1 + y2).toBeCloseTo(1, 3);
  });
});

describe("GradientFill radial", () => {
  it("is centered and reaches the corner by default, and fades to a transparent end", async () => {
    await render(
      <GradientFill
        kind="radial"
        colorStops={[
          { color: "rgba(94, 234, 212, 0.6)", offset: 0 },
          { color: "rgba(94, 234, 212, 0)", offset: 0.68 },
        ]}
      />,
    );
    const [gradient] = nodesWithProp(screen.toJSON(), "gradient");
    const flat = gradient?.props.gradient;
    if (!Array.isArray(flat)) throw new Error("gradient is not an array");
    expect(gradient?.props).toMatchObject({ cx: 0.5, cy: 0.5 });
    expect(Number(gradient?.props.rx)).toBeCloseTo(Math.SQRT1_2, 4);
    expect(Number(gradient?.props.ry)).toBeCloseTo(Math.SQRT1_2, 4);
    expect([flat[0], flat[2]]).toEqual([0, 0.68]);
    expect([1, 3].map((i) => (Number(flat[i]) >>> 24) & 0xff)).toEqual([Math.round(0.6 * 255), 0]);
  });

  it("takes its own center and radii", async () => {
    await render(
      <GradientFill
        kind="radial"
        cx={0.5}
        cy={1}
        rx={0.7071}
        ry={1.4142}
        colorStops={[
          { color: "#112233", offset: 0 },
          { color: "#445566", offset: 1 },
        ]}
      />,
    );
    const [gradient] = nodesWithProp(screen.toJSON(), "gradient");
    expect(gradient?.props).toMatchObject({ cx: 0.5, cy: 1, rx: 0.7071, ry: 1.4142 });
  });
});

describe("StrokePath", () => {
  it("draws the path with round caps and joins, hidden at progress 0 and drawing as it grows", async () => {
    const progress = new Animated.Value(0);
    await render(
      <StrokePath
        d="M0 46 L100 46"
        strokeWidth={3}
        color="#ffffff"
        pathLength={200}
        progress={progress}
      />,
    );
    const [path] = nodesWithProp(screen.toJSON(), "d");
    expect(path?.props).toMatchObject({
      d: "M0 46 L100 46",
      strokeWidth: 3,
      strokeLinecap: 1,
      strokeLinejoin: 1,
      strokeDasharray: [200, 200],
      strokeDashoffset: 200,
    });
    await act(() => {
      progress.setValue(0.25);
    });
    const [moved] = nodesWithProp(screen.toJSON(), "d");
    expect(moved?.props.strokeDashoffset).toBe(150);
  });
});

describe("LogoBars", () => {
  it("draws the five bars as rounded rects in one viewBox of logo units, in the color", async () => {
    await render(<LogoBars color="#123456" />);
    const [svg] = nodesWithProp(screen.toJSON(), "vbWidth");
    expect(svg?.props).toMatchObject({ vbWidth: 66, vbHeight: 100 });
    const rects = nodesWithProp(screen.toJSON(), "rx");
    expect(rects).toHaveLength(5);
    [4, 36, 60, 28, 4].forEach((length, index) => {
      expect(rects[index]?.props).toMatchObject({
        matrix: [1, 0, 0, 1, index * 15, (100 - (length + 6)) / 2],
        width: 6,
        height: length + 6,
        rx: 3,
        fill: { type: 0, payload: argb("#123456") >>> 0 },
      });
    });
  });
});
