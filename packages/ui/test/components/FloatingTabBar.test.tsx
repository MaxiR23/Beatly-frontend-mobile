// packages/ui/test/components/FloatingTabBar.test.tsx
//
// Tests for the FloatingTabBar.
//
// Tested:
// - FloatingTabBar
// - floatingTabBarClearance
// - dockedTabBarHeight
// - floatingTabBarStackHeight
//
// What is covered:
// - icon-only tabs with roles and labels, the selected one, the press, the clearance formula
// - the accessory and the pill at the same width, the window width minus the gutter on each side; the tabs
//   sharing it evenly at the control height; the accessory's xs gap
// - on Android: the docked full-width block instead of the pill, icon and visible name per tab, the selected tab's
//   role and tone, Home filled only when selected, the eased fade from the block's top to the tab row's top behind the status strip and the accessory, its stops, the opaque base under the row and the inset overlapping it by one border width, the accessory's side inset and
//   gap, the block's height and the clearance from dockedTabBarHeight
// - on Android: the shade under the accessory, its position and stops, taking no touches, drawn only with an accessory and never on iOS
// - the status strip above the accessory in both bars (the pill's accessory width, the block's sides over the fade), the heights and clearances that include it
//
// Run with: pnpm --filter @beatly/ui test -- FloatingTabBar
//
// SEE: packages/ui/src/components/FloatingTabBar.tsx

import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Dimensions, Platform, Text } from "react-native";

import {
  dockedTabBarHeight,
  FloatingTabBar,
  floatingTabBarClearance,
  floatingTabBarStackHeight,
} from "../../src/components/FloatingTabBar.tsx";
import { border } from "../../src/tokens/border.ts";
import { color } from "../../src/tokens/color.ts";
import { icon } from "../../src/tokens/icon.ts";
import { radius } from "../../src/tokens/radius.ts";
import { layout, spacing } from "../../src/tokens/spacing.ts";
import { typography } from "../../src/tokens/typography.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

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

afterEach(() => {
  Platform.OS = "ios";
});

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

// The testIDs of the rendered tree, in document order.
function testIds(tree: unknown): string[] {
  const found: string[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(visit);
    if (!isJsonNode(node)) return;
    if (typeof node.props.testID === "string") found.push(node.props.testID);
    visit(node.children);
  };
  visit(tree);
  return found;
}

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

function makeTabs(onPress = jest.fn()) {
  return [
    { key: "a", icon: "house", label: "Home", selected: true, onPress },
    { key: "b", icon: "search", label: "Search", selected: false, onPress: jest.fn() },
  ] as const;
}

describe("FloatingTabBar", () => {
  it("draws each tab as an icon-only tab with its label", async () => {
    await render(<FloatingTabBar tabs={makeTabs()} bottomInset={0} />);
    expect(screen.getByRole("tab", { name: "Home" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Search" })).toBeTruthy();
    expect(screen.queryByText("Home")).toBeNull();
  });

  it("marks only the selected tab, with the muted background", async () => {
    await render(<FloatingTabBar tabs={makeTabs()} bottomInset={0} />);
    const home = screen.getByRole("tab", { name: "Home" });
    const search = screen.getByRole("tab", { name: "Search" });
    expect(home.props.accessibilityState).toMatchObject({ selected: true });
    expect(search.props.accessibilityState).toMatchObject({ selected: false });
    expect(home).toHaveStyle({ backgroundColor: color.overlay.muted });
    expect(search).not.toHaveStyle({ backgroundColor: color.overlay.muted });
  });

  it("calls the onPress of the pressed tab", async () => {
    const onPress = jest.fn();
    await render(<FloatingTabBar tabs={makeTabs(onPress)} bottomInset={0} />);
    await fireEvent.press(screen.getByRole("tab", { name: "Home" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("accessory", () => {
  it("draws the accessory above the tabs at the window width minus the gutters", async () => {
    await render(
      <FloatingTabBar tabs={makeTabs()} bottomInset={0} accessory={<Text>mini</Text>} />,
    );
    expect(screen.getByText("mini")).toBeTruthy();
    expect(screen.getByTestId("tab-accessory")).toHaveStyle({
      width: Dimensions.get("window").width - 2 * layout.gutter,
      marginBottom: spacing.xs,
    });
  });

  it("draws the pill at the accessory's width, the tabs sharing it evenly", async () => {
    await render(
      <FloatingTabBar tabs={makeTabs()} bottomInset={10} accessory={<Text>mini</Text>} />,
    );
    const barWidth = Dimensions.get("window").width - 2 * layout.gutter;
    expect(screen.getByTestId("tab-pill")).toHaveStyle({ width: barWidth });
    expect(screen.getByTestId("tab-accessory")).toHaveStyle({ width: barWidth });
    for (const name of ["Home", "Search"]) {
      expect(screen.getByRole("tab", { name })).toHaveStyle({
        flex: 1,
        height: layout.controlHeight,
      });
    }
    const outer = screen.getByTestId("tab-accessory").parent;
    expect(outer).toHaveStyle({ bottom: 10 + spacing.sm });
  });

  it("draws the pill at the window width minus the gutters without an accessory", async () => {
    await render(<FloatingTabBar tabs={makeTabs()} bottomInset={0} />);
    expect(screen.getByTestId("tab-pill")).toHaveStyle({
      width: Dimensions.get("window").width - 2 * layout.gutter,
    });
  });

  it("draws no accessory view without one", async () => {
    await render(<FloatingTabBar tabs={makeTabs()} bottomInset={0} />);
    expect(screen.queryByTestId("tab-accessory")).toBeNull();
  });
});

describe("floatingTabBarClearance", () => {
  it("adds the accessory's height and gap when there is one", () => {
    expect(floatingTabBarClearance(10, true)).toBe(
      floatingTabBarClearance(10) + layout.controlHeight + 2 * spacing.xs + spacing.xs,
    );
  });

  it("adds the bar offset, its height and one section gap to the inset", () => {
    expect(floatingTabBarClearance(10)).toBe(
      10 + spacing.sm + layout.controlHeight + 2 * spacing.xs + spacing.xl,
    );
  });
});

describe("Android docked bar", () => {
  beforeEach(() => {
    Platform.OS = "android";
  });

  it("docks a full-width block at the bottom edge instead of the pill", async () => {
    await render(<FloatingTabBar tabs={makeTabs()} bottomInset={0} />);
    expect(screen.queryByTestId("tab-pill")).toBeNull();
    expect(screen.getByTestId("tab-dock")).toHaveStyle({
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
    });
  });

  it("draws each tab with its icon and its visible name, sharing the width", async () => {
    await render(<FloatingTabBar tabs={makeTabs()} bottomInset={0} />);
    for (const name of ["Home", "Search"]) {
      expect(screen.getByText(name)).toBeTruthy();
      const tab = screen.getByRole("tab", { name });
      expect(tab).toHaveStyle({ flex: 1 });
      expect(flatStyle(tab.props.style).height).toBeGreaterThanOrEqual(layout.controlHeight);
    }
    expect(glyphs(screen.toJSON())).toHaveLength(2);
  });

  it("marks the selected tab in primary with the heavier role and the others in secondary", async () => {
    await render(<FloatingTabBar tabs={makeTabs()} bottomInset={0} />);
    expect(screen.getByRole("tab", { name: "Home" }).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(screen.getByRole("tab", { name: "Search" }).props.accessibilityState).toMatchObject({
      selected: false,
    });
    expect(screen.getByText("Home")).toHaveStyle({
      ...typography.tabLabelSelected,
      color: color.text.primary,
    });
    expect(screen.getByText("Search")).toHaveStyle({
      ...typography.meta,
      color: color.text.secondary,
    });
    for (const name of ["Home", "Search"]) {
      expect(screen.getByRole("tab", { name })).not.toHaveStyle({
        backgroundColor: color.overlay.muted,
      });
    }
  });

  it("fills the glyph of a selected tab that has a filled form only", async () => {
    const onPress = jest.fn();
    const tabs = (selected: boolean, fill: boolean) =>
      [
        { key: "a", icon: "house", label: "Home", selected, fillWhenSelected: fill, onPress },
        {
          key: "b",
          icon: "search",
          label: "Search",
          selected: false,
          fillWhenSelected: false,
          onPress,
        },
      ] as const;
    const { rerender } = await render(<FloatingTabBar tabs={tabs(true, true)} bottomInset={0} />);
    expect(glyphs(screen.toJSON())[0]?.props.fill).toBe(color.text.primary);
    expect(glyphs(screen.toJSON())[1]?.props.fill).toBe("none");
    await rerender(<FloatingTabBar tabs={tabs(false, true)} bottomInset={0} />);
    expect(glyphs(screen.toJSON())[0]?.props.fill).toBe("none");
    await rerender(<FloatingTabBar tabs={tabs(true, false)} bottomInset={0} />);
    expect(glyphs(screen.toJSON())[0]?.props.fill).toBe("none");
  });

  it.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])(
    "fades from the block's top to the tab row's top (accessory %s, status %s)",
    async (withAccessory, withStatus) => {
      await render(
        <FloatingTabBar
          tabs={makeTabs()}
          bottomInset={10}
          accessory={withAccessory ? <Text>mini</Text> : undefined}
          status={withStatus ? <Text>offline</Text> : undefined}
        />,
      );
      const rowHeight = dockedTabBarHeight(0) - spacing.xl;
      const fade = flatStyle(screen.getByTestId("tab-dock-fade").props.style);
      expect(fade.top).toBe(0);
      expect(fade.bottom).toBe(rowHeight + 10);
      // The opaque base covers the row and the inset, one border width up over the fade's end.
      const base = flatStyle(screen.getByTestId("tab-dock-base").props.style);
      expect(base.backgroundColor).toBe(color.surface.base);
      expect(base.height).toBe(rowHeight + 10 + border.width);
      expect(base.bottom).toBe(0);
      expect(base.top).toBeUndefined();
    },
  );

  it("draws the fade with the eased dockFade stops of the base surface, top to bottom", async () => {
    await render(<FloatingTabBar tabs={makeTabs()} bottomInset={0} />);
    const [gradient] = nodesWithProp(screen.toJSON(), "gradient");
    expect(gradient?.props).toMatchObject({ x1: "0", y1: "0", x2: "0", y2: "1" });
    const rgb = parseInt(color.surface.base.slice(1), 16);
    expect(gradient?.props.gradient).toEqual(
      color.gradient.dockFade.flatMap((stop) => [
        stop.offset,
        (Math.round(stop.opacity * 255) << 24) | rgb | 0,
      ]),
    );
    expect(color.gradient.dockFade.map((stop) => [stop.offset, stop.opacity])).toEqual([
      [0, 0],
      [0.15, 0.06],
      [0.3, 0.22],
      [0.45, 0.43],
      [0.6, 0.65],
      [0.75, 0.84],
      [0.88, 0.96],
      [1, 1],
    ]);
  });

  it("rests the accessory inside the block, spacing.sm from the sides and spacing.xs above the tabs", async () => {
    const { rerender } = await render(
      <FloatingTabBar tabs={makeTabs()} bottomInset={10} accessory={<Text>mini</Text>} />,
    );
    expect(screen.getByTestId("tab-accessory")).toHaveStyle({
      marginHorizontal: spacing.sm,
      marginBottom: spacing.xs,
    });
    await rerender(<FloatingTabBar tabs={makeTabs()} bottomInset={10} />);
    expect(screen.queryByTestId("tab-accessory")).toBeNull();
    expect(screen.getByTestId("tab-dock")).toBeTruthy();
    expect(screen.getByTestId("tab-dock-fade")).toBeTruthy();
  });

  it("shades right under the accessory, from behind its corners to spacing.md below it", async () => {
    await render(
      <FloatingTabBar tabs={makeTabs()} bottomInset={10} accessory={<Text>mini</Text>} />,
    );
    const shade = screen.getByTestId("tab-accessory-shade");
    expect(shade.props.pointerEvents).toBe("none");
    expect(shade).toHaveStyle({
      position: "absolute",
      left: radius.sm,
      right: radius.sm,
      bottom: -spacing.md,
      height: radius.sm + spacing.md,
    });
    // Drawn before the accessory and the tab row, so both are over it.
    const ids = testIds(screen.toJSON());
    expect(ids.indexOf("tab-accessory-shade")).toBeGreaterThan(ids.indexOf("tab-dock-base"));
    expect(ids.indexOf("tab-accessory-shade")).toBeLessThan(ids.indexOf("tab-row"));
    expect(screen.getByTestId("tab-accessory").children[0]).toBe(shade);
  });

  it("draws the shade at full strength down to the accessory's bottom edge, then eased to 0", async () => {
    await render(
      <FloatingTabBar tabs={makeTabs()} bottomInset={0} accessory={<Text>mini</Text>} />,
    );
    const [, shade] = nodesWithProp(screen.toJSON(), "gradient");
    expect(shade?.props).toMatchObject({ x1: "0", y1: "0", x2: "0", y2: "1" });
    const edge = radius.sm / (radius.sm + spacing.md);
    const stops = [
      { offset: 0, opacity: 1 },
      ...color.gradient.accessoryShade.map((stop) => ({
        offset: edge + stop.offset * (1 - edge),
        opacity: stop.opacity,
      })),
    ];
    // color.overlay.backdrop is black at 0.6: each stop's opacity is scaled by it.
    expect(color.overlay.backdrop).toBe("rgba(0, 0, 0, 0.6)");
    expect(shade?.props.gradient).toEqual(
      stops.flatMap((stop) => [stop.offset, (Math.round(stop.opacity * 0.6 * 255) << 24) | 0]),
    );
    expect(color.gradient.accessoryShade.map((stop) => [stop.offset, stop.opacity])).toEqual([
      [0, 1],
      [0.25, 0.84],
      [0.5, 0.5],
      [0.75, 0.16],
      [1, 0],
    ]);
  });

  it("draws no shade without an accessory, the status strip alone included", async () => {
    await render(
      <FloatingTabBar tabs={makeTabs()} bottomInset={0} status={<Text>offline</Text>} />,
    );
    expect(screen.queryByTestId("tab-accessory-shade")).toBeNull();
  });

  it("draws no shade on the iOS pill", async () => {
    Platform.OS = "ios";
    await render(
      <FloatingTabBar tabs={makeTabs()} bottomInset={0} accessory={<Text>mini</Text>} />,
    );
    expect(screen.queryByTestId("tab-accessory-shade")).toBeNull();
  });

  it("sizes the block from dockedTabBarHeight", async () => {
    const { rerender } = await render(<FloatingTabBar tabs={makeTabs()} bottomInset={10} />);
    expect(screen.getByTestId("tab-dock")).toHaveStyle({ height: dockedTabBarHeight(10) });
    await rerender(
      <FloatingTabBar tabs={makeTabs()} bottomInset={10} accessory={<Text>mini</Text>} />,
    );
    expect(screen.getByTestId("tab-dock")).toHaveStyle({ height: dockedTabBarHeight(10, true) });
  });

  it("calls the onPress of the pressed tab", async () => {
    const onPress = jest.fn();
    await render(<FloatingTabBar tabs={makeTabs(onPress)} bottomInset={0} />);
    await fireEvent.press(screen.getByRole("tab", { name: "Home" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("dockedTabBarHeight", () => {
  it("adds the fade zone, the tab row and the inset", () => {
    expect(dockedTabBarHeight(10)).toBe(
      spacing.xl +
        (spacing.sm +
          icon.size.lg +
          spacing.xs +
          typography.tabLabelSelected.lineHeight +
          spacing.sm) +
        10,
    );
  });

  it("adds the accessory and its gap", () => {
    expect(dockedTabBarHeight(10, true)).toBe(
      dockedTabBarHeight(10) + layout.controlHeight + 2 * spacing.xs + spacing.xs,
    );
  });

  it("is the clearance on Android", () => {
    Platform.OS = "android";
    expect(floatingTabBarClearance(10)).toBe(dockedTabBarHeight(10));
    expect(floatingTabBarClearance(10, true)).toBe(dockedTabBarHeight(10, true));
  });
});

describe("status strip", () => {
  it("draws the status above the accessory at its width on the pill", async () => {
    await render(
      <FloatingTabBar
        tabs={makeTabs()}
        bottomInset={0}
        accessory={<Text>mini</Text>}
        status={<Text>offline</Text>}
      />,
    );
    const ids = testIds(screen.toJSON());
    expect(ids.indexOf("tab-status")).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf("tab-status")).toBeLessThan(ids.indexOf("tab-accessory"));
    expect(screen.getByTestId("tab-status")).toHaveStyle({
      width: Dimensions.get("window").width - 2 * layout.gutter,
      marginBottom: spacing.xs,
    });
  });

  it("draws the status above the pill without an accessory", async () => {
    await render(
      <FloatingTabBar tabs={makeTabs()} bottomInset={0} status={<Text>offline</Text>} />,
    );
    const ids = testIds(screen.toJSON());
    expect(ids.indexOf("tab-status")).toBeLessThan(ids.indexOf("tab-pill"));
    expect(screen.queryByTestId("tab-accessory")).toBeNull();
  });

  it("draws no status view without one", async () => {
    await render(<FloatingTabBar tabs={makeTabs()} bottomInset={0} />);
    expect(screen.queryByTestId("tab-status")).toBeNull();
  });

  describe("on Android", () => {
    beforeEach(() => {
      Platform.OS = "android";
    });

    it("rests the status inside the block above the mini player, spacing.sm from the sides", async () => {
      await render(
        <FloatingTabBar
          tabs={makeTabs()}
          bottomInset={10}
          accessory={<Text>mini</Text>}
          status={<Text>offline</Text>}
        />,
      );
      expect(screen.getByTestId("tab-status")).toHaveStyle({
        marginHorizontal: spacing.sm,
        marginBottom: spacing.xs,
      });
      const ids = testIds(screen.toJSON());
      expect(ids.indexOf("tab-status")).toBeLessThan(ids.indexOf("tab-accessory"));
      expect(ids.indexOf("tab-accessory")).toBeLessThan(ids.indexOf("tab-row"));
    });

    it("rests the status above the tab row without an accessory", async () => {
      await render(
        <FloatingTabBar tabs={makeTabs()} bottomInset={10} status={<Text>offline</Text>} />,
      );
      const ids = testIds(screen.toJSON());
      expect(ids.indexOf("tab-status")).toBeLessThan(ids.indexOf("tab-row"));
    });

    it("sizes the block with the status from dockedTabBarHeight", async () => {
      const { rerender } = await render(
        <FloatingTabBar
          tabs={makeTabs()}
          bottomInset={10}
          accessory={<Text>mini</Text>}
          status={<Text>offline</Text>}
        />,
      );
      expect(screen.getByTestId("tab-dock")).toHaveStyle({
        height: dockedTabBarHeight(10, true, true),
      });
      await rerender(
        <FloatingTabBar tabs={makeTabs()} bottomInset={10} status={<Text>offline</Text>} />,
      );
      expect(screen.getByTestId("tab-dock")).toHaveStyle({
        height: dockedTabBarHeight(10, false, true),
      });
    });

    it.each([false, true])("makes the clearance the block's height (accessory %s)", (a) => {
      expect(floatingTabBarClearance(10, a, true)).toBe(dockedTabBarHeight(10, a, true));
    });
  });

  it.each([false, true])("adds the strip and its gap to the height (accessory %s)", (a) => {
    expect(dockedTabBarHeight(10, a, true) - dockedTabBarHeight(10, a)).toBe(
      layout.statusStripHeight + spacing.xs,
    );
  });

  it.each([false, true])("adds the strip and its gap to the iOS clearance (accessory %s)", (a) => {
    expect(floatingTabBarClearance(10, a, true) - floatingTabBarClearance(10, a)).toBe(
      layout.statusStripHeight + spacing.xs,
    );
  });

  it.each([false, true])(
    "keeps the stack height plus one section gap as the clearance (accessory %s)",
    (a) => {
      expect(floatingTabBarStackHeight(10, a) + spacing.xl).toBe(floatingTabBarClearance(10, a));
    },
  );
});
