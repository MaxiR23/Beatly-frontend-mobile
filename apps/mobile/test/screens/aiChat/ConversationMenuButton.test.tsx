// apps/mobile/test/screens/aiChat/ConversationMenuButton.test.tsx
//
// Tests for the options button of a conversation row, over the iOS system menu and without it.
//
// Tested:
// - ConversationMenuButton with the native menu available and not
//
// What is covered:
// - with the system menu: a narrow menu labelled More options, with Pin (Unpin for a pinned conversation), Rename and Delete in order, the glyphs pin, pencil and trash and only Delete destructive; choosing an item calls onSelect with its key and the conversation
// - without it: a narrow More options button that opens the sheet with the conversation
//
// Run with: pnpm --filter @beatly/mobile test -- ConversationMenuButton
//
// SEE: apps/mobile/src/screens/aiChat/ConversationMenuButton.tsx

import type { AiConversationListItem } from "@beatly/core";
import { layout } from "@beatly/ui";
import { beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { i18n } from "../../../src/adapters/i18n.ts";
import { resources } from "../../../src/i18n/resources.ts";
import { ConversationMenuButton } from "../../../src/screens/aiChat/ConversationMenuButton.tsx";
import { flatStyle } from "../../helpers/flatStyle.ts";

interface MenuItem {
  key: string;
  label: string;
  icon: string;
  destructive: boolean;
  onSelect: () => void;
}
const mockMenu: { items: readonly MenuItem[]; narrow: boolean | undefined; available: boolean } = {
  items: [],
  narrow: undefined,
  available: true,
};

jest.mock("@beatly/ui/native", () => {
  const actual = jest.requireActual<Record<string, unknown>>("@beatly/ui/native");
  return {
    ...actual,
    isNativeMenuAvailable: () => mockMenu.available,
    NativeMenu: (props: { items: readonly MenuItem[]; narrow?: boolean }) => {
      mockMenu.items = props.items;
      mockMenu.narrow = props.narrow;
      return null;
    },
  };
});

const en = resources.en.aiChat;

const item = (pinned: boolean): AiConversationListItem => ({
  id: 7,
  title: "Road trip",
  kind: "playlist",
  createdAt: 1,
  updatedAt: 2,
  pinned,
});

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  mockMenu.items = [];
  mockMenu.narrow = undefined;
  mockMenu.available = true;
});

describe("ConversationMenuButton with the system menu", () => {
  it("lists Pin, Rename and Delete with their glyphs, only Delete destructive", async () => {
    await render(
      <ConversationMenuButton item={item(false)} onSelect={jest.fn()} onOpenSheet={jest.fn()} />,
    );
    expect(mockMenu.narrow).toBe(true);
    expect(mockMenu.items.map((entry) => [entry.key, entry.label, entry.icon])).toEqual([
      ["pin", en.history.actions.pin, "pin"],
      ["rename", en.history.actions.rename, "pencil"],
      ["delete", en.history.actions.delete, "trash"],
    ]);
    expect(mockMenu.items.map((entry) => entry.destructive)).toEqual([false, false, true]);
  });

  it("offers Unpin for a pinned conversation", async () => {
    await render(
      <ConversationMenuButton item={item(true)} onSelect={jest.fn()} onOpenSheet={jest.fn()} />,
    );
    expect(mockMenu.items[0]).toMatchObject({ key: "unpin", label: en.history.actions.unpin });
  });

  it("calls onSelect with the key and the conversation", async () => {
    const onSelect = jest.fn();
    await render(
      <ConversationMenuButton item={item(false)} onSelect={onSelect} onOpenSheet={jest.fn()} />,
    );
    mockMenu.items[2]?.onSelect();
    expect(onSelect).toHaveBeenCalledWith("delete", item(false));
  });
});

describe("ConversationMenuButton without the system menu", () => {
  it("draws a narrow More options button that opens the sheet", async () => {
    mockMenu.available = false;
    const onOpenSheet = jest.fn();
    await render(
      <ConversationMenuButton item={item(false)} onSelect={jest.fn()} onOpenSheet={onOpenSheet} />,
    );
    const button = screen.getByRole("button", { name: en.history.more });
    expect(flatStyle(button.props.style).width).toBe(layout.iconButtonNarrow);
    await fireEvent.press(button);
    expect(onOpenSheet).toHaveBeenCalledWith(item(false));
  });
});
