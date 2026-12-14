// apps/mobile/test/screens/trackMenu/TrackMenuButton.test.tsx
//
// Tests for the track menu button over the iOS system menu.
//
// Tested:
// - TrackMenuButton with the native menu available
//
// What is covered:
// - the system menu's first item is ask the AI with the sparkles icon and the label only, with an active key
// - without an active key the system menu has no AI item
// - choosing the item opens the chat about that track (the sheet's highlight, subtitle and animation do not exist in the system menu)
//
// Run with: pnpm --filter @beatly/mobile test -- TrackMenuButton
//
// SEE: apps/mobile/src/screens/trackMenu/TrackMenuButton.tsx

import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, waitFor } from "@testing-library/react-native";

import { resources } from "../../../src/i18n/resources.ts";
import { activeAi } from "../aiChat/aiChatHelpers.tsx";
import { fullTrack, setupMenu } from "./trackMenuHelpers.tsx";

interface MenuItem {
  key: string;
  label: string;
  icon: string;
  onSelect: () => void;
}
const mockMenu: { items: readonly MenuItem[] } = { items: [] };
jest.mock("@beatly/ui/native", () => {
  const actual = jest.requireActual<Record<string, unknown>>("@beatly/ui/native");
  return {
    ...actual,
    isNativeMenuAvailable: () => true,
    NativeMenu: (props: { items: readonly MenuItem[] }) => {
      mockMenu.items = props.items;
      return null;
    },
  };
});

const en = resources.en;

describe("the track menu button with the system menu", () => {
  beforeEach(() => {
    mockMenu.items = [];
  });

  it("puts ask the AI first with the sparkles icon and no subtitle, only with an active key", async () => {
    const ai = activeAi();
    const ctx = await setupMenu({ aiKeyStore: ai.aiKeyStore, storage: ai.storage });
    await waitFor(() => {
      expect(mockMenu.items[0]?.key).toBe("askAi");
    });
    expect(mockMenu.items[0]).toMatchObject({
      label: en.trackMenu.items.askAi,
      icon: "sparkles",
    });
    await act(() => {
      mockMenu.items[0]?.onSelect();
    });
    expect(ctx.openChat).toHaveBeenCalledWith({ track: fullTrack });
  });

  it("has no AI item without an active key", async () => {
    await setupMenu();
    expect(mockMenu.items.map((item) => item.key)).not.toContain("askAi");
    expect(mockMenu.items.length).toBeGreaterThan(0);
  });
});
