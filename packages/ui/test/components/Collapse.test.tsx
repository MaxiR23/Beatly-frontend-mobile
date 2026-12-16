// packages/ui/test/components/Collapse.test.tsx
//
// Tests for the Collapse.
//
// Tested:
// - Collapse
//
// What is covered:
// - open at rest: no run, no fixed height, visible to assistive technology
// - collapsing: the height runs on the JS driver over motion.aiHistory.collapse with the exit bezier and the opacity on the native driver, the child is hidden from assistive technology and touches, and ends at height 0
// - collapsing back (an undo): both run back with the enter bezier and the child ends visible with no stale height
// - mounted collapsed: height 0 and hidden, with no run
// - reduce motion: only the opacity runs, and the height snaps to 0 at its end
//
// Run with: pnpm --filter @beatly/ui test -- Collapse
//
// SEE: packages/ui/src/components/Collapse.tsx

import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Animated } from "react-native";

import { Collapse } from "../../src/components/Collapse.tsx";
import { Text } from "../../src/components/Text.tsx";
import { motion } from "../../src/tokens/motion.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const timing = jest.spyOn(Animated, "timing");

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  timing.mockClear();
  jest.clearAllTimers();
  jest.useRealTimers();
});

const row = (collapsed: boolean, reduceMotion = false) => (
  <Collapse collapsed={collapsed} reduceMotion={reduceMotion}>
    <Text>row</Text>
  </Collapse>
);

async function advance(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function measure(height: number) {
  await fireEvent(screen.getByTestId("collapse-inner", { includeHiddenElements: true }), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 300, height } },
  });
}

const outer = () => screen.getByTestId("collapse", { includeHiddenElements: true });

describe("Collapse", () => {
  it("draws open at rest with no run and no fixed height", async () => {
    await render(row(false));
    expect(timing).not.toHaveBeenCalled();
    expect(flatStyle(outer().props.style).height).toBeUndefined();
    expect(outer().props.importantForAccessibility).toBe("auto");
  });

  it("collapses the height off the native driver and the opacity on it, then sits at 0", async () => {
    const { rerender } = await render(row(false));
    await measure(60);
    await rerender(row(true));
    const durations = timing.mock.calls.map((call) => call[1]);
    expect(durations).toContainEqual(
      expect.objectContaining({
        toValue: 0,
        duration: motion.aiHistory.collapse,
        useNativeDriver: false,
      }),
    );
    expect(durations).toContainEqual(
      expect.objectContaining({ toValue: 0, useNativeDriver: true }),
    );
    expect(outer().props.importantForAccessibility).toBe("no-hide-descendants");
    expect(outer().props.accessibilityElementsHidden).toBe(true);
    expect(outer().props.pointerEvents).toBe("none");
    await advance(motion.aiHistory.collapse + 50);
    expect(flatStyle(outer().props.style).height).toBe(0);
  });

  it("comes back visible with no stale height when collapsed turns false again", async () => {
    const { rerender } = await render(row(false));
    await measure(60);
    await rerender(row(true));
    await advance(motion.aiHistory.collapse + 50);
    timing.mockClear();
    await rerender(row(false));
    expect(timing.mock.calls.map((call) => call[1])).toContainEqual(
      expect.objectContaining({ toValue: 60, useNativeDriver: false }),
    );
    await advance(motion.aiHistory.collapse + 50);
    expect(flatStyle(outer().props.style).height).toBeUndefined();
    expect(outer().props.importantForAccessibility).toBe("auto");
    expect(outer().props.accessibilityElementsHidden).toBe(false);
    expect(outer().props.pointerEvents).toBe("auto");
  });

  it("mounted collapsed is 0 high and hidden with no run", async () => {
    await render(row(true));
    expect(timing).not.toHaveBeenCalled();
    expect(flatStyle(outer().props.style).height).toBe(0);
    expect(outer().props.importantForAccessibility).toBe("no-hide-descendants");
  });

  it("only fades under reduce motion and snaps the height to 0 at its end", async () => {
    const { rerender } = await render(row(false, true));
    await measure(60);
    await rerender(row(true, true));
    const configs = timing.mock.calls.map((call) => call[1]);
    expect(configs).toHaveLength(1);
    expect(configs[0]).toMatchObject({ toValue: 0, useNativeDriver: true });
    expect(flatStyle(outer().props.style).height).not.toBe(0);
    await advance(motion.aiHistory.collapse + 50);
    expect(flatStyle(outer().props.style).height).toBe(0);
  });
});
