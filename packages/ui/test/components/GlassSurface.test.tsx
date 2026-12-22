// packages/ui/test/components/GlassSurface.test.tsx
//
// Tests for the GlassSurface.
//
// Tested:
// - GlassSurface
// - isGlassAvailable
//
// What is covered:
// - the solid fallback when glass is unavailable, the glass view when it is, the availability test
// - the barRect variant: small corners and the bar's padding, while the bar keeps the pill
// - the shadows: shadow.control on the Android barRect, shadow.floating on every other fallback variant and on the iOS barRect
// - the strip and stripRect variants: the strip height, the capsule on iOS and small corners on Android, a centered row padded spacing.md
// - the tint on the fallback as the flat color under a color.overlay.onImage filter, both with the surface's corners, neither without a tint, both fading in on a late color; the tint on the glass view
//
// Run with: pnpm --filter @beatly/ui test -- GlassSurface
//
// SEE: packages/ui/src/components/GlassSurface.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { Animated, Platform, Text } from "react-native";

import { GlassSurface, isGlassAvailable } from "../../src/components/GlassSurface.tsx";
import { color } from "../../src/tokens/color.ts";
import { motion } from "../../src/tokens/motion.ts";
import { radius } from "../../src/tokens/radius.ts";
import { shadow } from "../../src/tokens/shadow.ts";
import { layout, spacing } from "../../src/tokens/spacing.ts";

interface ReactNativeView {
  View: unknown;
}

const mockGlass = { available: false };
jest.mock("expo-glass-effect", () => {
  const { View } = jest.requireActual<ReactNativeView>("react-native");
  return {
    GlassView: View,
    isLiquidGlassAvailable: () => mockGlass.available,
    isGlassEffectAPIAvailable: () => mockGlass.available,
  };
});

afterEach(() => {
  mockGlass.available = false;
  Platform.OS = "ios";
});

describe("GlassSurface", () => {
  it("draws the solid fallback when glass is unavailable", async () => {
    await render(
      <GlassSurface variant="bar" testID="surface">
        <Text>inside</Text>
      </GlassSurface>,
    );
    expect(screen.getByText("inside")).toBeTruthy();
    expect(screen.getByTestId("surface")).toHaveStyle({
      backgroundColor: color.surface.raised,
      borderColor: color.surface.border,
    });
  });

  it("draws the glass view without the fallback background when glass is available", async () => {
    mockGlass.available = true;
    await render(
      <GlassSurface variant="sheet" testID="surface">
        <Text>inside</Text>
      </GlassSurface>,
    );
    expect(screen.getByText("inside")).toBeTruthy();
    expect(screen.getByTestId("surface")).not.toHaveStyle({
      backgroundColor: color.surface.raised,
    });
  });

  it("draws the barRect variant with small corners and the bar's padding", async () => {
    await render(
      <GlassSurface variant="barRect" testID="surface">
        <Text>inside</Text>
      </GlassSurface>,
    );
    expect(screen.getByTestId("surface")).toHaveStyle({
      borderRadius: radius.sm,
      padding: spacing.xs,
      flexDirection: "row",
    });
    expect(screen.getByTestId("surface")).not.toHaveStyle({ borderRadius: radius.full });
  });

  it.each([
    ["android", "barRect", shadow.control],
    ["android", "bar", shadow.floating],
    ["android", "strip", shadow.floating],
    ["android", "stripRect", shadow.floating],
    ["android", "sheet", shadow.floating],
    ["android", "circle", shadow.floating],
    ["ios", "barRect", shadow.floating],
    ["ios", "bar", shadow.floating],
  ] as const)("casts the %s %s shadow", async (os, variant, expected) => {
    Platform.OS = os;
    await render(
      <GlassSurface variant={variant} testID="surface">
        <Text>inside</Text>
      </GlassSurface>,
    );
    expect(screen.getByTestId("surface")).toHaveStyle(expected);
  });

  it.each([
    ["strip", radius.full],
    ["stripRect", radius.sm],
  ] as const)("draws the %s variant at the strip height", async (variant, corner) => {
    await render(
      <GlassSurface variant={variant} testID="surface">
        <Text>inside</Text>
      </GlassSurface>,
    );
    expect(screen.getByTestId("surface")).toHaveStyle({
      height: layout.statusStripHeight,
      borderRadius: corner,
      paddingHorizontal: spacing.md,
      gap: spacing.sm,
      flexDirection: "row",
      alignItems: "center",
    });
  });

  it("keeps the bar variant as a pill", async () => {
    await render(
      <GlassSurface variant="bar" testID="surface">
        <Text>inside</Text>
      </GlassSurface>,
    );
    expect(screen.getByTestId("surface")).toHaveStyle({ borderRadius: radius.full });
  });

  it("draws the circle variant as a control-height circle", async () => {
    await render(
      <GlassSurface variant="circle" testID="surface">
        <Text>inside</Text>
      </GlassSurface>,
    );
    expect(screen.getByTestId("surface")).toHaveStyle({
      width: layout.controlHeight,
      height: layout.controlHeight,
    });
  });

  // The two layers of the tint: the cover color and the filter over it.
  const tintLayers = () => screen.getByTestId("tinted-tint").children;

  const surface = (tint: string | null) => (
    <GlassSurface variant="bar" tint={tint} testID="tinted">
      <Text>inside</Text>
    </GlassSurface>
  );

  it("draws the flat tint under the dark filter and neither without a tint", async () => {
    const view = await render(surface("#123456"));
    expect(screen.getByTestId("tinted")).toHaveStyle({ backgroundColor: color.surface.raised });
    const [tint, filter, ...rest] = tintLayers();
    expect(rest).toHaveLength(0);
    expect(tint).toHaveStyle({ backgroundColor: "#123456", borderRadius: radius.full });
    expect(filter).toHaveStyle({
      backgroundColor: color.overlay.onImage,
      borderRadius: radius.full,
    });
    await view.rerender(surface(null));
    expect(screen.getByTestId("tinted")).toHaveStyle({ backgroundColor: color.surface.raised });
    expect(screen.queryByTestId("tinted-tint")).toBeNull();
  });

  it("fades the tint and the filter in together on a late color", async () => {
    const timing = jest.spyOn(Animated, "timing");
    const view = await render(surface(null));
    await view.rerender(surface("#123456"));
    expect(timing).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 1, duration: motion.duration.base }),
    );
    // One animated layer holds both, so they share its opacity.
    expect(screen.getByTestId("tinted-tint")).toHaveStyle({ opacity: 0 });
    expect(tintLayers()).toHaveLength(2);
    timing.mockRestore();
  });

  it("passes the tint to the glass view as its tint color", async () => {
    mockGlass.available = true;
    await render(
      <GlassSurface variant="bar" tint="#123456" testID="tinted">
        <Text>inside</Text>
      </GlassSurface>,
    );
    expect(screen.getByTestId("tinted").props.tintColor).toBe("#123456");
  });

  it("reports glass only on iOS when the library says it is available", () => {
    expect(isGlassAvailable()).toBe(false);
    mockGlass.available = true;
    expect(isGlassAvailable()).toBe(true);
    Platform.OS = "android";
    expect(isGlassAvailable()).toBe(false);
  });
});
