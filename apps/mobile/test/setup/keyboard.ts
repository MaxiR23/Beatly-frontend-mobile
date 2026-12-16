// apps/mobile/test/setup/keyboard.ts
//
// Test setup: replaces react-native-keyboard-controller with the library's own jest mock (react-native-keyboard-controller/jest), so no test loads its native module or Reanimated.
//
// Tested:
// - Not a test itself; loaded by the jest `setupFiles` of apps/mobile
//
// What is covered:
// apps/mobile/test
//
import { jest } from "@jest/globals";

jest.mock("react-native-keyboard-controller", () =>
  jest.requireActual<object>("react-native-keyboard-controller/jest"),
);
