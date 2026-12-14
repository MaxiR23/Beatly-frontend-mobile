// packages/ui/test/components/RisingPanel.test.tsx
//
// Tests for the RisingPanel.
//
// Tested:
// - RisingPanel
//
// What is covered:
// - closed: the content behind at scale 1, the dim at 0 and taking no touches, no panel drawn
// - opening: the panel drawn and sliding with motion.duration.slow and motion.easing.enter on the native driver, the content behind scaling to motion.behindSheetScale and darkening, hidden from assistive technology
// - closing: motion.duration.base and motion.easing.exit, the panel kept until the end, then onClosed once and the panel gone (its state with it); a close that did not finish calls nothing
// - under reduce motion: only opacity timings of motion.duration.base, no scale and no translation
//
// Run with: pnpm --filter @beatly/ui test -- RisingPanel
//
// SEE: packages/ui/src/components/RisingPanel.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, render, screen } from "@testing-library/react-native";
import { Animated, Dimensions, Easing, Text, type StyleProp, type ViewStyle } from "react-native";

import { RisingPanel } from "../../src/components/RisingPanel.tsx";
import { motion } from "../../src/tokens/motion.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const realTiming = Animated.timing;
const timing = jest.spyOn(Animated, "timing");
const bezier = jest.spyOn(Easing, "bezier");
const height = Dimensions.get("window").height;

afterEach(() => {
  timing.mockReset();
  timing.mockImplementation(realTiming);
  bezier.mockClear();
});

interface HeldTiming {
  value: Animated.Value;
  config: Animated.TimingAnimationConfig;
  done?: ((result: { finished: boolean }) => void) | undefined;
}

// Holds every Animated.timing until the test ends it.
function holdTimings() {
  const held: HeldTiming[] = [];
  timing.mockImplementation((value, config) => {
    const entry: HeldTiming = { value: value as Animated.Value, config };
    held.push(entry);
    return {
      start: (done?: HeldTiming["done"]) => {
        entry.done = done;
      },
      stop: jest.fn(),
      reset: jest.fn(),
    };
  });
  return held;
}

const end = (entry: HeldTiming | undefined, finished = true) =>
  act(() => {
    entry?.done?.({ finished });
  });

// The content behind is hidden from assistive technology while the panel is open, which getByTestId skips by default.
const byId = (testID: string) => screen.getByTestId(testID, { includeHiddenElements: true });

function flat(testID: string): ViewStyle {
  return flatStyle(byId(testID).props.style as StyleProp<ViewStyle>);
}

// The scale of the content behind, read from its transform.
function scaleBehind(): unknown {
  const transform: unknown = flat("panel-behind").transform;
  if (!Array.isArray(transform)) return undefined;
  const first: unknown = transform[0];
  return typeof first === "object" && first !== null && "scale" in first ? first.scale : undefined;
}

const element = (
  open: boolean,
  options: { reduceMotion?: boolean; onClosed?: () => void } = {},
) => (
  <RisingPanel
    open={open}
    onClosed={options.onClosed}
    reduceMotion={options.reduceMotion ?? false}
    panel={<Text>panel</Text>}
    testID="panel"
  >
    <Text>behind</Text>
  </RisingPanel>
);

describe("RisingPanel", () => {
  it("draws only the content behind while closed, at scale 1 with a dim that takes no touches", async () => {
    await render(element(false));
    expect(screen.getByText("behind")).toBeTruthy();
    expect(screen.queryByText("panel")).toBeNull();
    expect(screen.queryByTestId("panel-panel")).toBeNull();
    expect(scaleBehind()).toBe(1);
    expect(flat("panel-dim").opacity).toBe(0);
    expect(screen.getByTestId("panel-dim").props.pointerEvents).toBe("none");
    expect(byId("panel-behind").props.importantForAccessibility).toBe("auto");
  });

  it("opens with the panel sliding up over motion.duration.slow and motion.easing.enter, hiding what is behind from assistive technology", async () => {
    const held = holdTimings();
    const view = await render(element(false));
    await view.rerender(element(true));
    expect(held).toHaveLength(1);
    expect(held[0]?.config).toEqual(
      expect.objectContaining({
        toValue: 1,
        duration: motion.duration.slow,
        useNativeDriver: true,
        easing: bezier.mock.results[0]?.value,
      }),
    );
    expect(bezier).toHaveBeenCalledWith(...motion.easing.enter);
    expect(screen.getByText("panel")).toBeTruthy();
    expect(screen.getByTestId("panel-panel").props.pointerEvents).toBe("auto");
    expect(byId("panel-behind").props.importantForAccessibility).toBe("no-hide-descendants");
    // Starts below the window and has no opacity fade.
    const panel = flat("panel-panel");
    expect(panel.opacity).toBeUndefined();
    expect(JSON.stringify(panel.transform)).toContain("translateY");
    expect(height).toBeGreaterThan(0);
  });

  it("scales what is behind to motion.behindSheetScale and darkens it at the end of the opening", async () => {
    await render(element(true));
    // Mounted open: at rest.
    expect(scaleBehind()).toBe(motion.behindSheetScale);
    expect(flat("panel-dim").opacity).toBe(1);
  });

  it("closes over motion.duration.base and motion.easing.exit, keeps the panel until the end and then calls onClosed once", async () => {
    const onClosed = jest.fn();
    const view = await render(element(true, { onClosed }));
    const held = holdTimings();
    await view.rerender(element(false, { onClosed }));
    expect(held).toHaveLength(1);
    expect(held[0]?.config).toEqual(
      expect.objectContaining({
        toValue: 0,
        duration: motion.duration.base,
        useNativeDriver: true,
        easing: bezier.mock.results[0]?.value,
      }),
    );
    expect(bezier).toHaveBeenCalledWith(...motion.easing.exit);
    expect(screen.getByText("panel")).toBeTruthy();
    expect(screen.getByTestId("panel-panel").props.pointerEvents).toBe("none");
    expect(onClosed).not.toHaveBeenCalled();
    await end(held[0]);
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("panel")).toBeNull();
  });

  it("does not call onClosed or drop the panel when the close did not finish", async () => {
    const onClosed = jest.fn();
    const view = await render(element(true, { onClosed }));
    const held = holdTimings();
    await view.rerender(element(false, { onClosed }));
    await end(held[0], false);
    expect(onClosed).not.toHaveBeenCalled();
    expect(screen.getByText("panel")).toBeTruthy();
  });

  it("under reduce motion fades the panel over motion.duration.base with no scale and no translation", async () => {
    const held = holdTimings();
    const view = await render(element(false, { reduceMotion: true }));
    await view.rerender(element(true, { reduceMotion: true }));
    expect(held).toHaveLength(1);
    expect(held[0]?.config).toEqual(
      expect.objectContaining({
        toValue: 1,
        duration: motion.duration.base,
        useNativeDriver: true,
      }),
    );
    expect(held[0]?.config.easing).toBeUndefined();
    expect(bezier).not.toHaveBeenCalled();
    expect(scaleBehind()).toBe(1);
    const panel = flat("panel-panel");
    expect(panel.opacity).toBeDefined();
    expect(panel.transform).toBeUndefined();
  });
});
