// apps/mobile/test/adapters/keyboard.test.tsx
//
// Tests for the keyboard adapter.
//
// Tested:
// - useKeyboardOpen
//
// What is covered:
// - it starts from the keyboard's current visibility
// - it is true from keyboardWillShow and false from keyboardWillHide
// - it removes both subscriptions on unmount
//
// Run with: pnpm --filter @beatly/mobile test -- keyboard
//
// SEE: apps/mobile/src/adapters/keyboard.ts

import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";

import { useKeyboardOpen } from "../../src/adapters/keyboard.ts";

type Handler = () => void;

const mockIsVisible = jest.fn<() => boolean>();
const mockAddListener = jest.fn<(event: string, handler: Handler) => { remove: () => void }>();
jest.mock("react-native-keyboard-controller", () => ({
  KeyboardController: { isVisible: () => mockIsVisible() },
  KeyboardEvents: {
    addListener: (event: string, handler: Handler) => mockAddListener(event, handler),
  },
}));

let handlers: Record<string, Handler>;
let removes: Record<string, jest.Mock>;

beforeEach(() => {
  handlers = {};
  removes = {};
  mockIsVisible.mockReset().mockReturnValue(false);
  mockAddListener.mockReset().mockImplementation((event, handler) => {
    handlers[event] = handler;
    const remove = jest.fn();
    removes[event] = remove;
    return { remove };
  });
});

describe("useKeyboardOpen", () => {
  it("starts from the keyboard's current visibility", async () => {
    mockIsVisible.mockReturnValue(true);
    const { result } = await renderHook(() => useKeyboardOpen());
    expect(result.current).toBe(true);
  });

  it("is true from keyboardWillShow and false from keyboardWillHide", async () => {
    const { result } = await renderHook(() => useKeyboardOpen());
    expect(result.current).toBe(false);
    await act(() => {
      handlers.keyboardWillShow?.();
    });
    expect(result.current).toBe(true);
    await act(() => {
      handlers.keyboardWillHide?.();
    });
    expect(result.current).toBe(false);
  });

  it("removes both subscriptions on unmount", async () => {
    const { unmount } = await renderHook(() => useKeyboardOpen());
    await unmount();
    expect(removes.keyboardWillShow).toHaveBeenCalledTimes(1);
    expect(removes.keyboardWillHide).toHaveBeenCalledTimes(1);
  });
});
