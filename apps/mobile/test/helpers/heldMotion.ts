// apps/mobile/test/helpers/heldMotion.ts
//
// Test helper: holds the Animated.timing runs a test picks, so it can assert the state in the middle of an animation and release it, never racing real time.
//
// Tested:
// - Not a test itself; used by the AI chat screen tests that look at a state while an animation is running
//
// What is covered:
// - holdTimings: the runs whose config the matcher accepts never end by themselves; release ends every held run with finished true inside act; the held runs still show in the spy's calls
//
// Run with: pnpm --filter @beatly/mobile test -- aiChat
//
// SEE: apps/mobile/test/helpers/sheetMotion.ts

import { jest } from "@jest/globals";
import { act } from "@testing-library/react-native";
import { Animated } from "react-native";

type Done = (result: { finished: boolean }) => void;
type TimingConfig = Parameters<typeof Animated.timing>[1];

// Captured at load, before any spy of a test.
const realTiming = Animated.timing.bind(Animated);

export function holdTimings(
  spy: jest.SpiedFunction<typeof Animated.timing>,
  match: (config: TimingConfig) => boolean,
) {
  let pending: Done[] = [];
  spy.mockImplementation((value, config) => {
    if (!match(config)) return realTiming(value, config);
    return {
      start: (done?: Done) => {
        pending.push(done ?? (() => undefined));
      },
      stop: jest.fn(),
      reset: jest.fn(),
    };
  });
  return {
    count: () => pending.length,
    async release() {
      const done = pending;
      pending = [];
      await act(() => {
        for (const fn of done) fn({ finished: true });
      });
    },
  };
}
