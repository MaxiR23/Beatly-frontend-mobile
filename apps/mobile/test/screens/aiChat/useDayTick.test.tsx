// apps/mobile/test/screens/aiChat/useDayTick.test.tsx
//
// Tests for the day tick of the AI history screens.
//
// Tested:
// - useDayTick
//
// What is covered:
// - the current date at mount; a new date at the next local midnight, and again the next midnight after that
// - a new date when the app turns active again, and none for another state
// - the listener removed when the hook unmounts, and no timer renewed after it
//
// Run with: pnpm --filter @beatly/mobile test -- useDayTick
//
// SEE: apps/mobile/src/screens/aiChat/useDayTick.ts

import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import { useDayTick } from "../../../src/screens/aiChat/useDayTick.ts";

let listener: (state: AppStateStatus) => void = () => undefined;
const remove = jest.fn();

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 15, 23, 59, 50));
  remove.mockClear();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    listener = handler;
    return { remove };
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("useDayTick", () => {
  it("renews the date at the next local midnight and the one after", async () => {
    const { result } = await renderHook(() => useDayTick());
    expect(result.current.getDate()).toBe(15);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(9_000);
    });
    expect(result.current.getDate()).toBe(15);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2_000);
    });
    expect(result.current.getDate()).toBe(16);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(24 * 3_600_000);
    });
    expect(result.current.getDate()).toBe(17);
  });

  it("renews the date when the app turns active, and not for another state", async () => {
    const { result } = await renderHook(() => useDayTick());
    const first = result.current;
    jest.setSystemTime(new Date(2026, 11, 16, 8, 0, 0));
    await act(() => {
      listener("background");
    });
    expect(result.current).toBe(first);
    await act(() => {
      listener("active");
    });
    expect(result.current.getDate()).toBe(16);
  });

  it("removes its listener and renews no timer when it unmounts", async () => {
    const { unmount } = await renderHook(() => useDayTick());
    await unmount();
    expect(remove).toHaveBeenCalledTimes(1);
    const before = jest.getTimerCount();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(24 * 3_600_000);
    });
    expect(jest.getTimerCount()).toBeLessThanOrEqual(before);
  });
});
