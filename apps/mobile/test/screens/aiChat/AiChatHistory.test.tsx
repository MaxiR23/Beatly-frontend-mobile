// apps/mobile/test/screens/aiChat/AiChatHistory.test.tsx
//
// Tests for the history of the AI chat: the header button, the Recientes sheet, Conversaciones and opening a conversation.
//
// Tested:
// - AiChatScreen (the history surfaces)
//
// What is covered:
// - the header: History left of New conversation, and History opening Recientes
// - Recientes: the four most recently updated conversations (a recent unpinned one ahead of old pinned ones), a divider and See all; loading, the expected empty and the failed read with its retry; the open conversation marked
// - See all closes the sheet and slides Conversaciones in from the right (a run over motion.duration.slow); its back arrow runs it out over motion.duration.base and unmounts it after that run
// - Conversaciones: the groups Pinned, Today, Yesterday, This week and Earlier in order with their rows; loading, the expected empty and the failed read with its retry; a row's icon, title on one line, meta and More options; the open conversation marked as selected
// - tapping a row (in Recientes or in Conversaciones) closes what lists it and then shows that conversation, entering through the cascade, and sending continues it; tapping the open one only closes
// - opening another conversation while an answer is on its way: the answer is not drawn in the opened one, no working line, and it is in the first conversation when it is opened again
// - the Android back leaves Conversaciones and then closes the chat
// - reduce motion: Conversaciones slides in as a fade only
//
// Run with: pnpm --filter @beatly/mobile test -- AiChatHistory
//
// SEE: apps/mobile/src/screens/aiChat/AiChatScreen.tsx

import { motion } from "@beatly/ui";
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { AccessibilityInfo, Animated, BackHandler, Dimensions } from "react-native";

import { i18n } from "../../../src/adapters/i18n.ts";
import { resources } from "../../../src/i18n/resources.ts";
import { flatStyle } from "../../helpers/flatStyle.ts";
import { holdTimings } from "../../helpers/heldMotion.ts";
import { answerOf, ask, field, seedConversations, setup } from "./aiChatHelpers.tsx";

const en = resources.en.aiChat;
const tc = resources.en.common;

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

let timing: jest.SpiedFunction<typeof Animated.timing>;

beforeEach(() => {
  timing = jest.spyOn(Animated, "timing");
});

const reduce = jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled");

afterEach(() => {
  jest.restoreAllMocks();
  reduce.mockResolvedValue(false);
});

const DAY = 86_400_000;
const nowMs = Date.now();
// Local noon of the day `days` ago, so a conversation is in that day's bucket whatever the hour the suite runs at.
const daysAgo = (days: number, hour = 12) => {
  const date = new Date(nowMs - days * DAY);
  date.setHours(hour, 0, 0, 0);
  return date.getTime();
};

const six = [
  { text: "pinned old", at: daysAgo(40), pinned: true },
  { text: "earlier one", at: daysAgo(30) },
  { text: "this week one", at: daysAgo(4) },
  { text: "yesterday one", at: daysAgo(1) },
  { text: "today first", at: daysAgo(0, 8), kind: "playlist" as const },
  { text: "today second", at: daysAgo(0, 9) },
] as const;

const seedSix = async (ctx: Parameters<typeof seedConversations>[0]) => {
  await seedConversations(ctx, six);
};

const openRecents = async () => {
  await fireEvent.press(screen.getByRole("button", { name: en.history.open }));
  return await screen.findByTestId("ai-recents-sheet");
};

const seeAll = async () => {
  await openRecents();
  await fireEvent.press(screen.getByRole("button", { name: en.history.seeAll }));
  return await screen.findByTestId("ai-conversations");
};

describe("the history button and the Recientes sheet", () => {
  it("draws History left of New conversation and opens Recientes", async () => {
    await setup({ seed: seedSix });
    const actions = screen.getByTestId("ai-chat-header-actions");
    expect(
      within(actions)
        .getAllByRole("button")
        .map((button) => String(button.props.accessibilityLabel)),
    ).toEqual([en.history.open, en.newConversation]);
    const sheet = await openRecents();
    expect(within(sheet).getByText(en.history.recents)).toBeTruthy();
  });

  it("draws the four most recently updated conversations, a divider and See all", async () => {
    await setup({ seed: seedSix });
    const sheet = await openRecents();
    await waitFor(() => {
      expect(within(sheet).getAllByTestId(/^ai-recent-/)).toHaveLength(4);
    });
    // The pinned old one is the oldest of all, so it is not among the four.
    expect(within(sheet).queryByText("pinned old")).toBeNull();
    const titles = within(sheet)
      .getAllByTestId(/^ai-recent-/)
      .map((row) => within(row).getAllByText(/./)[0]?.props.children as string);
    expect(titles).toEqual(["today second", "today first", "yesterday one", "this week one"]);
    expect(within(sheet).getByRole("button", { name: en.history.seeAll })).toBeTruthy();
  });

  it("puts a recent unpinned conversation ahead of old pinned ones", async () => {
    await setup({
      seed: async (ctx) => {
        await seedConversations(ctx, [
          ...[1, 2, 3, 4, 5].map((n) => ({
            text: `old pinned ${String(n)}`,
            at: daysAgo(60 - n),
            pinned: true,
          })),
          { text: "just used", at: daysAgo(0, 9) },
        ]);
      },
    });
    const sheet = await openRecents();
    await waitFor(() => {
      expect(within(sheet).getByText("just used")).toBeTruthy();
    });
    const first = within(sheet).getAllByTestId(/^ai-recent-/)[0];
    expect(first && within(first).getByText("just used")).toBeTruthy();
  });

  it("marks the open conversation", async () => {
    await setup({ seed: seedSix });
    const sheet = await openRecents();
    const rows = await within(sheet).findAllByRole("button", { selected: true });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.props.accessibilityLabel).toContain("today second");
  });

  it("draws the expected empty with no conversation", async () => {
    await setup();
    const sheet = await openRecents();
    expect(await within(sheet).findByText(en.history.empty)).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: en.history.seeAll })).toBeTruthy();
  });

  it("draws the loading state while the list is read", async () => {
    await setup({
      aiHistory: {
        list: () => new Promise(() => undefined),
      },
    });
    const sheet = await openRecents();
    expect(within(sheet).getByLabelText(tc.loading)).toBeTruthy();
  });

  it("draws the failed read with a retry that reads again", async () => {
    const { aiHistory } = await setup({
      aiHistory: { list: () => Promise.resolve({ kind: "storage_failure", cause: "read" }) },
    });
    const sheet = await openRecents();
    expect(await within(sheet).findByText(tc.error.generic)).toBeTruthy();
    const reads = aiHistory.list.mock.calls.length;
    await fireEvent.press(within(sheet).getByRole("link", { name: tc.retry }));
    await waitFor(() => {
      expect(aiHistory.list.mock.calls.length).toBeGreaterThan(reads);
    });
  });
});

describe("Conversaciones", () => {
  it("slides in from the right over motion.duration.slow once See all is pressed", async () => {
    await setup({ seed: seedSix });
    const panel = await seeAll();
    expect(panel).toBeTruthy();
    const slide = screen.getByTestId("slide-panel");
    expect(flatStyle(slide.props.style).transform).toEqual([
      { translateX: Dimensions.get("window").width },
    ]);
    expect(
      timing.mock.calls.some(
        ([, config]) => config.duration === motion.duration.slow && config.useNativeDriver,
      ),
    ).toBe(true);
    await waitFor(() => {
      expect(screen.queryByTestId("ai-recents-sheet")).toBeNull();
    });
  });

  it("runs out to the right over motion.duration.base and unmounts after that run", async () => {
    await setup({ seed: seedSix });
    await seeAll();
    await waitFor(() => {
      expect(screen.queryByTestId("ai-recents-sheet")).toBeNull();
    });
    const out = holdTimings(
      timing,
      (config) =>
        config.duration === motion.duration.base && config.useNativeDriver && config.toValue === 0,
    );
    await fireEvent.press(screen.getByRole("button", { name: en.history.back }));
    expect(out.count()).toBe(1);
    expect(screen.getByTestId("slide-panel").props.pointerEvents).toBe("none");
    expect(screen.getByTestId("ai-conversations")).toBeTruthy();
    await out.release();
    expect(screen.queryByTestId("slide-panel")).toBeNull();
  });

  it("groups the conversations in Pinned, Today, Yesterday, This week and Earlier", async () => {
    await setup({ seed: seedSix });
    await seeAll();
    const list = await screen.findByTestId("ai-conversations-list");
    await waitFor(() => {
      expect(within(list).getByText(en.history.groups.today)).toBeTruthy();
    });
    const order = within(list)
      .getAllByText(/.+/)
      .map((node) => node.props.children as unknown)
      .filter(
        (text): text is string =>
          typeof text === "string" &&
          (Object.values(en.history.groups).includes(text) ||
            [
              "pinned old",
              "earlier one",
              "this week one",
              "yesterday one",
              "today first",
              "today second",
            ].includes(text)),
      );
    // The title text is also drawn once more for the flash copy; keep the first of each.
    expect([...new Set(order)]).toEqual([
      en.history.groups.pinned,
      "pinned old",
      en.history.groups.today,
      "today second",
      "today first",
      en.history.groups.yesterday,
      "yesterday one",
      en.history.groups.thisWeek,
      "this week one",
      en.history.groups.before,
      "earlier one",
    ]);
  });

  it("draws a row with its icon, the title on one line, the meta and More options", async () => {
    await setup({ seed: seedSix });
    await seeAll();
    const rows = await screen.findAllByTestId(/^ai-conversation-\d+$/);
    expect(rows).toHaveLength(6);
    const first = rows[0];
    if (first === undefined) throw new Error("no row");
    expect(
      within(first).getAllByText(/./, { includeHiddenElements: true })[0]?.props.numberOfLines,
    ).toBe(1);
    expect(within(first).getByText(/· Question$|· Playlist$/)).toBeTruthy();
    expect(within(first).getByRole("button", { name: en.history.more })).toBeTruthy();
  });

  it("marks the open conversation as selected for assistive technology", async () => {
    await setup({ seed: seedSix });
    await seeAll();
    const list = await screen.findByTestId("ai-conversations-list");
    const selected = await within(list).findAllByRole("button", { selected: true });
    expect(selected).toHaveLength(1);
    expect(selected[0]?.props.accessibilityLabel).toContain("today second");
  });

  it("draws the expected empty with no conversation", async () => {
    await setup();
    await seeAll();
    expect(await screen.findByText(en.history.empty)).toBeTruthy();
  });

  it("draws the loading state while the list is read", async () => {
    await setup({ aiHistory: { list: () => new Promise(() => undefined) } });
    await seeAll();
    expect(within(screen.getByTestId("ai-conversations")).getByLabelText(tc.loading)).toBeTruthy();
  });

  it("draws the failed read with a retry that reads again", async () => {
    const { aiHistory } = await setup({
      aiHistory: { list: () => Promise.resolve({ kind: "storage_failure", cause: "read" }) },
    });
    await seeAll();
    const reads = aiHistory.list.mock.calls.length;
    const retry = await within(screen.getByTestId("ai-conversations")).findByRole("button", {
      name: tc.retry,
    });
    await fireEvent.press(retry);
    await waitFor(() => {
      expect(aiHistory.list.mock.calls.length).toBeGreaterThan(reads);
    });
  });

  it("only fades in under reduce motion", async () => {
    await setup({ seed: seedSix, reduceMotion: true });
    await seeAll();
    const style = flatStyle(screen.getByTestId("slide-panel").props.style);
    expect(style.transform).toBeUndefined();
    expect(style).toHaveProperty("opacity");
  });
});

describe("opening a conversation", () => {
  it("taps a row of Conversaciones: it closes, then that conversation enters, and sending continues it", async () => {
    const ctx = await setup({ seed: seedSix, outcomes: [answerOf("new answer")] });
    await seeAll();
    expect(await screen.findAllByTestId(/^ai-conversation-\d+$/)).toHaveLength(6);
    const out = holdTimings(
      timing,
      (config) =>
        config.duration === motion.duration.base && config.useNativeDriver && config.toValue === 0,
    );
    await fireEvent.press(await screen.findByRole("button", { name: /yesterday one/ }));
    expect(out.count()).toBe(1);
    // Still the conversation that was open, until the panel has gone.
    expect(ctx.aiHistory.open).not.toHaveBeenCalled();
    await out.release();
    await waitFor(() => {
      expect(ctx.aiHistory.open).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText("yesterday one")).toBeTruthy();
    expect(screen.queryByTestId("slide-panel")).toBeNull();
    expect(
      timing.mock.calls.some(([, config]) => config.duration === motion.detailCascade.duration),
    ).toBe(true);
    await ask("and then");
    const id = ctx.aiHistory.open.mock.calls[0]?.[0] ?? -1;
    await waitFor(() => {
      expect(ctx.aiHistory.reserve).toHaveBeenCalledWith(id, expect.anything(), expect.anything());
    });
  });

  it("taps a row of Recientes: the sheet closes and then that conversation shows", async () => {
    const ctx = await setup({ seed: seedSix });
    const sheet = await openRecents();
    await fireEvent.press(await within(sheet).findByRole("button", { name: /yesterday one/ }));
    await waitFor(() => {
      expect(ctx.aiHistory.open).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText("yesterday one")).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByTestId("ai-recents-sheet")).toBeNull();
    });
  });

  it("taps the open conversation: it only closes", async () => {
    const ctx = await setup({ seed: seedSix });
    await seeAll();
    await fireEvent.press(await screen.findByRole("button", { name: /today second/ }));
    await waitFor(() => {
      expect(screen.queryByTestId("slide-panel")).toBeNull();
    });
    expect(ctx.aiHistory.open).not.toHaveBeenCalled();
    expect(screen.getByText("today second")).toBeTruthy();
  });

  it("opening another conversation while an answer is on its way stores it there and never draws it", async () => {
    const ctx = await setup({ seed: seedSix, hold: true });
    await ask("hello again");
    await waitFor(() => {
      expect(ctx.aiAsk).toHaveBeenCalledTimes(1);
    });
    const sheet = await openRecents();
    await fireEvent.press(await within(sheet).findByRole("button", { name: /yesterday one/ }));
    await waitFor(() => {
      expect(ctx.aiHistory.open).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("ai-recents-sheet")).toBeNull();
    });
    expect(await screen.findByText("yesterday one")).toBeTruthy();
    expect(screen.queryByTestId("ai-working")).toBeNull();
    await act(() => {
      ctx.release.current(answerOf("late answer"));
    });
    await waitFor(() => {
      expect(ctx.aiHistory.fill).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText("late answer")).toBeNull();
    expect(field().props.editable).toBe(true);
    // Back in the first conversation the answer is there.
    const again = await openRecents();
    await fireEvent.press(await within(again).findByRole("button", { name: /today second/ }));
    expect(await screen.findByText("late answer")).toBeTruthy();
  });
});

describe("the Android back", () => {
  it("leaves Conversaciones first and closes the chat after", async () => {
    const add = jest.spyOn(BackHandler, "addEventListener");
    const { onRequestClose } = await setup({ seed: seedSix });
    await seeAll();
    const press = add.mock.calls[0]?.[1];
    if (press === undefined) throw new Error("no back handler");
    let handled = false;
    await act(() => {
      handled = press({ type: "hardwareBackPress", timeStamp: 0 }) === true;
    });
    expect(handled).toBe(true);
    expect(onRequestClose).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByTestId("slide-panel")).toBeNull();
    });
    await act(() => {
      press({ type: "hardwareBackPress", timeStamp: 0 });
    });
    expect(onRequestClose).toHaveBeenCalledTimes(1);
  });
});
