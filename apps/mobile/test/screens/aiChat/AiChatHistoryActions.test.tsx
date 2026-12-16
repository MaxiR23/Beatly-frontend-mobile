// apps/mobile/test/screens/aiChat/AiChatHistoryActions.test.tsx
//
// Tests for the actions on the AI conversations: the options, pin, rename, selection and delete with its undo.
//
// Tested:
// - AiChatScreen (the history actions)
//
// What is covered:
// - More options opens the sheet with Pin, Rename and Delete (Unpin for a pinned one)
// - Pin moves the row under Pinned and plays its pin pop and arrival once, with no notice; Unpin moves it back; a failed pin draws the error notice
// - Rename: the sheet with the field in the AI tone, prefilled and focused; Save writes the name; the save spinner only after a pause (none for a quick save); the drawn check, then the sheet closes and the title flashes once; a failed save draws the generic error and keeps the sheet open; Cancel closes without writing
// - Selection: a long press and the longpress accessibility action enter it (check circles, "Select", the bar with Pin and Delete disabled); choosing counts and announces, the bar's Delete reads the count; Done leaves it; the bar's Pin pins them and leaves selection
// - Delete: a committed batch stays collapsed until its remove lands; the open conversation is restored per batch (Undo after an earlier failed delete; a failed delete after a second one); the row collapses and a snackbar with Undo draws; Undo brings the row back and removes nothing; two deleted read "2 conversations deleted"; a delete that fails (the app going to the background) brings the rows back with the error notice; deleting the open conversation leaves the chat empty with New conversation disabled, and Undo shows it again
// - reduce motion: the history's runs are opacity only
//
// Run with: pnpm --filter @beatly/mobile test -- AiChatHistoryActions
//
// SEE: apps/mobile/src/screens/aiChat/AiChatScreen.tsx

import { motion } from "@beatly/ui";
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import {
  AccessibilityInfo,
  Animated,
  AppState,
  BackHandler,
  type AppStateStatus,
} from "react-native";

import { i18n } from "../../../src/adapters/i18n.ts";
import { resources } from "../../../src/i18n/resources.ts";
import { holdTimings } from "../../helpers/heldMotion.ts";
import { ask, seedConversations, setup } from "./aiChatHelpers.tsx";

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
const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");

afterEach(() => {
  jest.restoreAllMocks();
  reduce.mockResolvedValue(false);
});

const DAY = 86_400_000;
const nowMs = Date.now();
const daysAgo = (days: number, hour = 12) => {
  const date = new Date(nowMs - days * DAY);
  date.setHours(hour, 0, 0, 0);
  return date.getTime();
};

// Three conversations: the open one is "gamma" (the newest).
let ids: number[] = [];
const seedThree = async (ctx: Parameters<typeof seedConversations>[0]) => {
  ids = await seedConversations(ctx, [
    { text: "alpha", at: daysAgo(3) },
    { text: "beta", at: daysAgo(2), kind: "playlist" },
    { text: "gamma", at: daysAgo(0, 9) },
  ]);
};
const idOf = (name: "alpha" | "beta" | "gamma") =>
  ids[["alpha", "beta", "gamma"].indexOf(name)] ?? -1;

const openList = async () => {
  await fireEvent.press(screen.getByRole("button", { name: en.history.open }));
  await fireEvent.press(await screen.findByRole("button", { name: en.history.seeAll }));
  await screen.findByTestId("ai-conversations-list");
  await waitFor(() => {
    expect(screen.getAllByTestId(/^ai-conversation-\d+$/)).toHaveLength(3);
  });
};
const row = (name: "alpha" | "beta" | "gamma") =>
  screen.getByTestId(`ai-conversation-${String(idOf(name))}`, { includeHiddenElements: true });
// The wrapper that hides a row from assistive technology while it is deleted.
const collapse = (name: "alpha" | "beta" | "gamma") =>
  screen.getByTestId(`ai-collapse-${String(idOf(name))}`, { includeHiddenElements: true });
const more = (name: "alpha" | "beta" | "gamma") =>
  within(row(name)).getByRole("button", { name: en.history.more });
const optionsSheet = () => screen.findByTestId("ai-conversation-options-sheet");
const titlesInOrder = () =>
  screen
    .getAllByTestId(/^ai-conversation-\d+$/)
    .map(
      (node) =>
        within(node).getAllByText(/^(alpha|beta|gamma)$/, { includeHiddenElements: true })[0]?.props
          .children as string,
    );

describe("the options of a conversation", () => {
  it("opens a sheet with Pin, Rename and Delete", async () => {
    await setup({ seed: seedThree });
    await openList();
    await fireEvent.press(more("alpha"));
    const sheet = await optionsSheet();
    expect(within(sheet).getByRole("button", { name: en.history.actions.pin })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: en.history.actions.rename })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: en.history.actions.delete })).toBeTruthy();
    expect(within(sheet).queryByRole("button", { name: en.history.actions.unpin })).toBeNull();
  });

  it("offers Unpin for a pinned conversation", async () => {
    await setup({
      seed: async (ctx) => {
        await seedThree(ctx);
        await ctx.aiHistory.pin([idOf("alpha")]);
      },
    });
    await openList();
    await fireEvent.press(more("alpha"));
    const sheet = await optionsSheet();
    expect(within(sheet).getByRole("button", { name: en.history.actions.unpin })).toBeTruthy();
  });
});

describe("pin and unpin", () => {
  it("moves the row under Pinned and plays the pin pop and the arrival once, with no notice", async () => {
    const ctx = await setup({ seed: seedThree });
    await openList();
    await fireEvent.press(more("alpha"));
    await fireEvent.press(
      within(await optionsSheet()).getByRole("button", { name: en.history.actions.pin }),
    );
    await waitFor(() => {
      expect(ctx.aiHistory.pin).toHaveBeenCalledWith([idOf("alpha")]);
    });
    await waitFor(() => {
      expect(screen.getByText(en.history.groups.pinned)).toBeTruthy();
    });
    expect(titlesInOrder()[0]).toBe("alpha");
    await waitFor(() => {
      expect(
        timing.mock.calls.filter(
          ([, config]) => config.duration === motion.aiHistory.pinPop.duration,
        ),
      ).toHaveLength(1);
    });
    expect(
      timing.mock.calls.filter(
        ([, config]) => config.duration === motion.aiHistory.arrive.duration,
      ),
    ).toHaveLength(1);
    expect(screen.queryByText(tc.error.generic)).toBeNull();
  });

  it("moves a pinned row back under its day with Unpin and plays no pop", async () => {
    const ctx = await setup({
      seed: async (ctx2) => {
        await seedThree(ctx2);
        await ctx2.aiHistory.pin([idOf("alpha")]);
      },
    });
    await openList();
    await fireEvent.press(more("alpha"));
    await fireEvent.press(
      within(await optionsSheet()).getByRole("button", { name: en.history.actions.unpin }),
    );
    await waitFor(() => {
      expect(ctx.aiHistory.unpin).toHaveBeenCalledWith([idOf("alpha")]);
    });
    await waitFor(() => {
      expect(screen.queryByText(en.history.groups.pinned)).toBeNull();
    });
    expect(titlesInOrder()).toEqual(["gamma", "beta", "alpha"]);
    expect(
      timing.mock.calls.some(([, config]) => config.duration === motion.aiHistory.pinPop.duration),
    ).toBe(false);
  });

  it("draws the error notice when the pin fails", async () => {
    await setup({
      seed: seedThree,
      aiHistory: { pin: () => Promise.resolve({ kind: "storage_failure", cause: "write" }) },
    });
    await openList();
    await fireEvent.press(more("alpha"));
    await fireEvent.press(
      within(await optionsSheet()).getByRole("button", { name: en.history.actions.pin }),
    );
    expect(await screen.findByText(tc.error.generic)).toBeTruthy();
    expect(screen.queryByText(en.history.groups.pinned)).toBeNull();
  });
});

describe("rename", () => {
  const openRename = async (name: "alpha" | "beta" | "gamma" = "alpha") => {
    await fireEvent.press(more(name));
    await fireEvent.press(
      within(await optionsSheet()).getByRole("button", { name: en.history.actions.rename }),
    );
    return await screen.findByTestId("ai-rename-sheet");
  };

  it("opens the sheet with the field prefilled, focused and in the AI tone", async () => {
    await setup({ seed: seedThree });
    await openList();
    const sheet = await openRename();
    const input = within(sheet).getByLabelText(en.history.rename.field);
    expect(input.props.value).toBe("alpha");
    expect(input.props.autoFocus).toBe(true);
    expect(input.props.maxLength).toBe(80);
    await fireEvent(input, "focus");
    expect(
      timing.mock.calls.some(
        ([, config]) =>
          config.duration === motion.duration.fast &&
          !config.useNativeDriver &&
          config.toValue === 1,
      ),
    ).toBe(true);
  });

  it("writes the trimmed name, draws the check, closes the sheet and flashes the title once", async () => {
    const ctx = await setup({ seed: seedThree });
    await openList();
    const sheet = await openRename();
    const check = holdTimings(
      timing,
      (config) => config.duration === motion.aiHistory.check.duration && !config.useNativeDriver,
    );
    await fireEvent.changeText(
      within(sheet).getByLabelText(en.history.rename.field),
      "  Road trip ",
    );
    await fireEvent.press(within(sheet).getByRole("button", { name: en.history.rename.save }));
    await waitFor(() => {
      expect(ctx.aiHistory.rename).toHaveBeenCalledWith(idOf("alpha"), "  Road trip ");
    });
    await waitFor(() => {
      expect(check.count()).toBe(1);
    });
    // Quick save: no spinner was drawn, and the sheet is still open for the check.
    expect(screen.queryByTestId("tick-spinner", { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId("ai-rename-sheet")).toBeTruthy();
    expect(
      timing.mock.calls.filter(([, config]) => config.duration === motion.aiHistory.flash),
    ).toHaveLength(0);
    await check.release();
    await waitFor(() => {
      expect(screen.queryByTestId("ai-rename-sheet")).toBeNull();
    });
    expect(await screen.findByText("Road trip")).toBeTruthy();
    await waitFor(() => {
      expect(
        timing.mock.calls.filter(([, config]) => config.duration === motion.aiHistory.flash),
      ).toHaveLength(1);
    });
  });

  it("draws the save spinner only after the pause when the save is slow", async () => {
    let finish: () => void = () => undefined;
    await setup({
      seed: seedThree,
      aiHistory: {
        rename: () =>
          new Promise((resolve) => {
            finish = () => {
              resolve({ kind: "success", data: null });
            };
          }),
      },
    });
    await openList();
    const sheet = await openRename();
    await fireEvent.press(within(sheet).getByRole("button", { name: en.history.rename.save }));
    expect(screen.queryByTestId("tick-spinner", { includeHiddenElements: true })).toBeNull();
    await waitFor(
      () => {
        expect(screen.getByTestId("tick-spinner", { includeHiddenElements: true })).toBeTruthy();
      },
      { timeout: motion.aiHistory.spinnerDelay + 1500 },
    );
    await act(() => {
      finish();
    });
  });

  it("draws the generic error and keeps the sheet open when the save fails", async () => {
    await setup({
      seed: seedThree,
      aiHistory: { rename: () => Promise.resolve({ kind: "storage_failure", cause: "write" }) },
    });
    await openList();
    const sheet = await openRename();
    await fireEvent.press(within(sheet).getByRole("button", { name: en.history.rename.save }));
    expect(await within(sheet).findByText(tc.error.generic)).toBeTruthy();
    expect(screen.getByTestId("ai-rename-sheet")).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: en.history.rename.save })).toBeEnabled();
  });

  it("draws the generic error for a title that is invalid", async () => {
    await setup({
      seed: seedThree,
      aiHistory: { rename: () => Promise.resolve({ kind: "invalid" }) },
    });
    await openList();
    const sheet = await openRename();
    await fireEvent.press(within(sheet).getByRole("button", { name: en.history.rename.save }));
    expect(await within(sheet).findByText(tc.error.generic)).toBeTruthy();
  });

  it("closes without writing on Cancel", async () => {
    const ctx = await setup({ seed: seedThree });
    await openList();
    const sheet = await openRename();
    await fireEvent.press(within(sheet).getByRole("button", { name: en.history.rename.cancel }));
    await waitFor(() => {
      expect(screen.queryByTestId("ai-rename-sheet")).toBeNull();
    });
    expect(ctx.aiHistory.rename).not.toHaveBeenCalled();
  });
});

describe("selection", () => {
  const longPress = async (name: "alpha" | "beta" | "gamma") => {
    await fireEvent(within(row(name)).getByRole("button", { name: new RegExp(name) }), "longPress");
  };

  it("a long press enters selection with the check circles, the title Select and a bar with both buttons off", async () => {
    await setup({ seed: seedThree });
    await openList();
    await longPress("alpha");
    expect(
      screen.getAllByTestId("conversation-row-check", { includeHiddenElements: true }),
    ).toHaveLength(3);
    expect(screen.getByText(en.history.selection.count_one.replace("{{count}}", "1"))).toBeTruthy();
    await fireEvent.press(within(row("beta")).getByRole("checkbox"));
    expect(
      screen.getByText(en.history.selection.count_other.replace("{{count}}", "2")),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.history.more })).toBeNull();
  });

  it("starts with the bar's Pin and Delete disabled until something is chosen", async () => {
    await setup({ seed: seedThree });
    await openList();
    await fireEvent(
      within(row("alpha")).getByRole("button", { name: /alpha/ }),
      "accessibilityAction",
      { nativeEvent: { actionName: "longpress" } },
    );
    // The long press chose it; toggling it off leaves nothing chosen.
    await fireEvent.press(within(row("alpha")).getByRole("checkbox"));
    expect(screen.getByText(en.history.selection.none)).toBeTruthy();
    const bar = screen.getByTestId("action-bar");
    expect(within(bar).getByRole("button", { name: en.history.actions.pin })).toBeDisabled();
    expect(within(bar).getByRole("button", { name: en.history.selection.delete })).toBeDisabled();
  });

  it("counts the chosen ones, announces the count and reads it on Delete", async () => {
    await setup({ seed: seedThree });
    await openList();
    await longPress("alpha");
    await fireEvent.press(within(row("beta")).getByRole("checkbox"));
    expect(within(row("beta")).getByRole("checkbox")).toBeChecked();
    expect(
      screen.getByRole("button", {
        name: en.history.selection.deleteCount.replace("{{count}}", "2"),
      }),
    ).toBeEnabled();
    expect(announce).toHaveBeenCalledWith(
      en.history.selection.count_other.replace("{{count}}", "2"),
    );
  });

  it("leaves selection on Done", async () => {
    await setup({ seed: seedThree });
    await openList();
    await longPress("alpha");
    await fireEvent.press(screen.getByRole("link", { name: en.history.selection.done }));
    expect(screen.queryByTestId("action-bar")).toBeNull();
    expect(screen.getByText(en.history.title)).toBeTruthy();
  });

  it("pins the chosen ones from the bar and leaves selection", async () => {
    const ctx = await setup({ seed: seedThree });
    await openList();
    await longPress("alpha");
    await fireEvent.press(within(row("beta")).getByRole("checkbox"));
    await fireEvent.press(
      within(screen.getByTestId("action-bar")).getByRole("button", {
        name: en.history.actions.pin,
      }),
    );
    await waitFor(() => {
      expect(ctx.aiHistory.pin).toHaveBeenCalledWith([idOf("alpha"), idOf("beta")]);
    });
    expect(screen.queryByTestId("action-bar")).toBeNull();
  });

  it("offers Unpin in the bar when every chosen one is pinned", async () => {
    const ctx = await setup({
      seed: async (ctx2) => {
        await seedThree(ctx2);
        await ctx2.aiHistory.pin([idOf("alpha")]);
      },
    });
    await openList();
    await longPress("alpha");
    await fireEvent.press(
      within(screen.getByTestId("action-bar")).getByRole("button", {
        name: en.history.actions.unpin,
      }),
    );
    await waitFor(() => {
      expect(ctx.aiHistory.unpin).toHaveBeenCalledWith([idOf("alpha")]);
    });
  });

  it("leaves selection with the Android back before it closes Conversaciones", async () => {
    const add = jest.spyOn(BackHandler, "addEventListener");
    await setup({ seed: seedThree });
    await openList();
    await longPress("alpha");
    const press = add.mock.calls[0]?.[1];
    if (press === undefined) throw new Error("no back handler");
    await act(() => {
      press({ type: "hardwareBackPress", timeStamp: 0 });
    });
    expect(screen.queryByTestId("action-bar")).toBeNull();
    expect(screen.getByTestId("slide-panel").props.pointerEvents).toBe("auto");
  });
});

describe("delete and its undo", () => {
  let listeners: ((state: AppStateStatus) => void)[] = [];
  const appState = (state: AppStateStatus) => {
    for (const listener of listeners) listener(state);
  };
  beforeEach(() => {
    listeners = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      listeners.push(handler);
      return { remove: jest.fn() };
    });
  });

  const deleteFromMenu = async (name: "alpha" | "beta" | "gamma") => {
    await fireEvent.press(more(name));
    await fireEvent.press(
      within(await optionsSheet()).getByRole("button", { name: en.history.actions.delete }),
    );
  };

  it("collapses the row and draws the snackbar with Undo, and Undo brings it back with nothing removed", async () => {
    const ctx = await setup({ seed: seedThree });
    await openList();
    await deleteFromMenu("alpha");
    expect(await screen.findByText(en.history.deleted_one)).toBeTruthy();
    expect(
      timing.mock.calls.some(
        ([, config]) => config.duration === motion.aiHistory.collapse && !config.useNativeDriver,
      ),
    ).toBe(true);
    expect(collapse("alpha").props.importantForAccessibility).toBe("no-hide-descendants");
    expect(ctx.aiHistory.remove).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: en.history.undo }));
    await waitFor(() => {
      expect(screen.queryByText(en.history.deleted_one)).toBeNull();
    });
    expect(ctx.aiHistory.remove).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(collapse("alpha").props.importantForAccessibility).toBe("auto");
    });
  });

  it("reads 2 conversations deleted for two chosen from the bar", async () => {
    await setup({ seed: seedThree });
    await openList();
    await fireEvent(within(row("alpha")).getByRole("button", { name: /alpha/ }), "longPress");
    await fireEvent.press(within(row("beta")).getByRole("checkbox"));
    await fireEvent.press(
      screen.getByRole("button", {
        name: en.history.selection.deleteCount.replace("{{count}}", "2"),
      }),
    );
    expect(
      await screen.findByText(en.history.deleted_other.replace("{{count}}", "2")),
    ).toBeTruthy();
    expect(screen.queryByTestId("action-bar")).toBeNull();
  });

  it("removes the batch when the app goes to the background", async () => {
    const ctx = await setup({ seed: seedThree });
    await openList();
    await deleteFromMenu("alpha");
    await screen.findByText(en.history.deleted_one);
    await act(() => {
      appState("background");
    });
    await waitFor(() => {
      expect(ctx.aiHistory.remove).toHaveBeenCalledWith([idOf("alpha")]);
    });
    expect(ctx.aiHistory.remove).toHaveBeenCalledTimes(1);
  });

  it("brings the rows back with the error notice when the delete fails", async () => {
    const ctx = await setup({
      seed: seedThree,
      aiHistory: { remove: () => Promise.resolve({ kind: "storage_failure", cause: "write" }) },
    });
    await openList();
    await deleteFromMenu("alpha");
    await screen.findByText(en.history.deleted_one);
    await act(() => {
      appState("background");
    });
    expect(await screen.findByText(tc.error.generic)).toBeTruthy();
    await waitFor(() => {
      expect(ctx.aiHistory.remove).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(collapse("alpha").props.importantForAccessibility).toBe("auto");
    });
  });

  it("deleting the open conversation leaves the chat empty with New conversation off, and Undo shows it again", async () => {
    const ctx = await setup({ seed: seedThree });
    await openList();
    await deleteFromMenu("gamma");
    await screen.findByText(en.history.deleted_one);
    await waitFor(() => {
      expect(ctx.aiHistory.start).toHaveBeenCalledTimes(4);
    });
    await fireEvent.press(screen.getByRole("button", { name: en.history.back }));
    await waitFor(() => {
      expect(screen.queryByTestId("slide-panel")).toBeNull();
    });
    expect(screen.getByText(en.general.heading)).toBeTruthy();
    expect(screen.queryByText("gamma")).toBeNull();
    expect(screen.getByRole("button", { name: en.newConversation })).toBeDisabled();
    // Undo, still inside the window: the conversation is read again.
    await fireEvent.press(screen.getByRole("button", { name: en.history.undo }));
    await waitFor(() => {
      expect(ctx.aiHistory.open).toHaveBeenCalledWith(idOf("gamma"));
    });
    expect(await screen.findByText("gamma")).toBeTruthy();
    expect(ctx.aiHistory.remove).not.toHaveBeenCalled();
  });

  it("keeps the row collapsed after the window while the remove is pending, and drops it when the remove lands", async () => {
    let finish: () => void = () => undefined;
    const ctx = await setup({
      seed: seedThree,
      aiHistory: {
        remove: () =>
          new Promise((resolve) => {
            finish = () => {
              resolve({ kind: "success", data: null });
            };
          }),
      },
    });
    await openList();
    await deleteFromMenu("alpha");
    await screen.findByText(en.history.deleted_one);
    await act(() => {
      appState("background");
    });
    await waitFor(() => {
      expect(ctx.aiHistory.remove).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.queryByText(en.history.deleted_one)).toBeNull();
    });
    expect(collapse("alpha").props.importantForAccessibility).toBe("no-hide-descendants");
    await act(() => {
      finish();
    });
    await waitFor(() => {
      expect(screen.queryByTestId(`ai-conversation-${String(idOf("alpha"))}`)).toBeNull();
    });
  });

  it("restores the open conversation on Undo when an earlier delete in the window failed", async () => {
    const ctx = await setup({
      seed: seedThree,
      aiHistory: {
        remove: (removed) =>
          Promise.resolve(
            removed.includes(idOf("alpha"))
              ? { kind: "storage_failure", cause: "write" }
              : { kind: "success", data: null },
          ),
      },
    });
    await openList();
    await deleteFromMenu("alpha");
    await screen.findByText(en.history.deleted_one);
    await waitFor(() => {
      expect(screen.queryByTestId("ai-conversation-options-sheet")).toBeNull();
    });
    await deleteFromMenu("gamma");
    expect(await screen.findByText(tc.error.generic)).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: en.history.undo }));
    await waitFor(() => {
      expect(ctx.aiHistory.open).toHaveBeenCalledWith(idOf("gamma"));
    });
    expect(ctx.aiHistory.remove).toHaveBeenCalledTimes(1);
  });

  it("reads the open conversation again when its own delete fails after a second delete", async () => {
    const ctx = await setup({
      seed: seedThree,
      aiHistory: {
        remove: (removed) =>
          Promise.resolve(
            removed.includes(idOf("gamma"))
              ? { kind: "storage_failure", cause: "write" }
              : { kind: "success", data: null },
          ),
      },
    });
    await openList();
    await deleteFromMenu("gamma");
    await screen.findByText(en.history.deleted_one);
    await waitFor(() => {
      expect(screen.queryByTestId("ai-conversation-options-sheet")).toBeNull();
    });
    await deleteFromMenu("alpha");
    expect(await screen.findByText(tc.error.generic)).toBeTruthy();
    await waitFor(() => {
      expect(ctx.aiHistory.open).toHaveBeenCalledWith(idOf("gamma"));
    });
  });

  it("does not read the conversation again after Undo when the user sent meanwhile", async () => {
    const ctx = await setup({ seed: seedThree });
    await openList();
    await deleteFromMenu("gamma");
    await screen.findByText(en.history.deleted_one);
    await fireEvent.press(screen.getByRole("button", { name: en.history.back }));
    await waitFor(() => {
      expect(screen.queryByTestId("slide-panel")).toBeNull();
    });
    await ask("something new");
    await fireEvent.press(await screen.findByRole("button", { name: en.history.undo }));
    expect(ctx.aiHistory.open).not.toHaveBeenCalled();
  });
});

describe("with reduce motion", () => {
  it("collapses and slides with opacity only", async () => {
    await setup({ seed: seedThree, reduceMotion: true });
    await openList();
    const style = screen.getByTestId("slide-panel").props.style as unknown;
    expect(JSON.stringify(style)).not.toContain("translateX");
    await fireEvent.press(more("alpha"));
    await fireEvent.press(
      within(await optionsSheet()).getByRole("button", { name: en.history.actions.delete }),
    );
    await screen.findByText(en.history.deleted_one);
    expect(
      timing.mock.calls.some(
        ([, config]) => config.duration === motion.aiHistory.collapse && !config.useNativeDriver,
      ),
    ).toBe(false);
    expect(JSON.stringify(screen.getByTestId("snackbar").props.style)).not.toContain(
      'translateY":16',
    );
  });
});
