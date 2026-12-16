// apps/mobile/test/helpers/keyboard.ts
//
// Test helper: fires a keyboard event at the listeners the keyboard adapter registered on the library's jest mock.
//
// Tested:
// - Not a test itself; used by the AI chat screen tests
//
// What is covered:
// - emitKeyboard: calls, inside act, the handler of the last listener registered for keyboardWillShow or keyboardWillHide
//
// Run with: pnpm --filter @beatly/mobile test -- AiChatScreen
//
// SEE: apps/mobile/src/adapters/keyboard.ts, apps/mobile/test/setup/keyboard.ts

import { jest } from "@jest/globals";
import { act } from "@testing-library/react-native";

type KeyboardEvent = "keyboardWillShow" | "keyboardWillHide";

interface KeyboardMock {
  KeyboardEvents: { addListener: jest.Mock<(event: string, handler?: () => void) => unknown> };
}

export async function emitKeyboard(event: KeyboardEvent): Promise<void> {
  const { KeyboardEvents } = jest.requireMock<KeyboardMock>("react-native-keyboard-controller");
  const calls = KeyboardEvents.addListener.mock.calls.filter(
    (call): call is [string, () => void] => call[0] === event && typeof call[1] === "function",
  );
  const handler = calls.at(-1)?.[1];
  if (handler === undefined) throw new Error(`no listener for ${event}`);
  await act(() => {
    handler();
  });
}
