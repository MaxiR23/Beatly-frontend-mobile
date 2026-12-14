// apps/mobile/test/screens/trackMenu/TrackMenuHost.test.tsx
//
// Tests for the track menu host, button and sheet.
//
// Tested:
// - TrackMenuHost, TrackMenuButton and TrackMenuSheet, through the sheet fallback
//
// What is covered:
// - the sheet with only the items that apply, closing on a choice
// - the AI row: first and highlighted with its subtitle only with an active key, opening the chat about the track (or calling the screen's own action), animating the first time the menu opens and never again
// - the header: the regular cover on iOS; on Android the 48 cover full width with a divider under it
// - like through the likes service with the mapped input, the error notice for a rejected like and for a storage failure, hiding after its time, the error notice on Android at the bottom inset, hiding after its time, nothing for a pending one
// - a secondary artist without an id drawn by name in the sheet header, never linked
// - go to artist and go to album closing the sheet and calling the screen
// - remove calling the service for an own playlist, and the error notice when it fails
// - report a problem swapping the menu for the report form with the track's title, and sending the track attached
// - the sheet attached to the bottom and side edges, its content 34 above the bottom edge inside a native tab (the window's inset, not the tab's 83)
// - the menu drawn through its close, the picker opening only once it has closed
// - the closing menu taking no touches
//
// Run with: pnpm --filter @beatly/mobile test -- TrackMenuHost
//
// SEE: apps/mobile/src/screens/trackMenu/TrackMenuHost.tsx

import { color, layout, motion, spacing } from "@beatly/ui";
import { border } from "@beatly/ui/native";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Platform } from "react-native";

import { resources } from "../../../src/i18n/resources.ts";
import { expectSheetOverWindow } from "../../helpers/insets.tsx";
import { fullTrack, setupMenu } from "./trackMenuHelpers.tsx";
import { flatStyle } from "../../helpers/flatStyle.ts";
import { expectFlushRows } from "../../helpers/rowSpacing.ts";
import { activeAi } from "../aiChat/aiChatHelpers.tsx";
import { holdSheetMotion } from "../../helpers/sheetMotion.ts";

const en = resources.en;

afterEach(() => {
  Platform.OS = "ios";
  jest.useRealTimers();
});

const openMenu = () => fireEvent.press(screen.getByRole("button", { name: en.trackMenu.more }));
const choose = (label: string) => fireEvent.press(screen.getByRole("button", { name: label }));

describe("the track menu", () => {
  it("attaches the sheet to the bottom and side edges with its content the window's bottom inset above the edge inside a native tab", async () => {
    await setupMenu({}, { tab: true });
    await openMenu();
    expectSheetOverWindow({ top: false });
  });

  it("draws the sheet's song row at the small tier", async () => {
    await setupMenu();
    await openMenu();
    const sheet = screen.getByTestId("track-menu-sheet");
    expect(within(sheet).getByTestId("cover-single").props.source).toEqual([
      { uri: "test://img/t1/s" },
    ]);
  });

  it("on iOS draws the header with the regular cover and no divider", async () => {
    await setupMenu();
    await openMenu();
    expect(screen.queryByTestId("track-menu-sheet-divider")).toBeNull();
    expect(screen.queryByTestId("track-menu-sheet-header")).toBeNull();
    expect(flatStyle(screen.getByTestId("cover-single").props.style)).toMatchObject({
      width: layout.rowCover,
      height: layout.rowCover,
    });
  });

  it("on Android draws the 48 header cover full width and a divider under it", async () => {
    Platform.OS = "android";
    await setupMenu();
    await openMenu();
    expect(flatStyle(screen.getByTestId("track-menu-sheet-header").props.style)).toEqual({
      marginHorizontal: -spacing.xl,
    });
    expect(
      within(screen.getByTestId("track-menu-sheet-header")).getByTestId("track-menu-sheet-divider"),
    ).toBeTruthy();
    expect(flatStyle(screen.getByTestId("track-menu-sheet-divider").props.style)).toEqual({
      borderBottomColor: color.surface.border,
      borderBottomWidth: border.hairline,
      marginBottom: spacing.sm,
    });
    expect(flatStyle(screen.getByTestId("cover-single").props.style)).toMatchObject({
      width: layout.rowCoverMenu,
      height: layout.rowCoverMenu,
    });
  });

  it("puts no gap or margin between the action rows", async () => {
    await setupMenu();
    await openMenu();
    expectFlushRows(screen.getByTestId("track-menu-sheet"));
  });

  it("opens the sheet with only the items that apply", async () => {
    await setupMenu({}, { track: { ...fullTrack, coverUrl: null } });
    await openMenu();
    expect(screen.getByTestId("track-menu-sheet")).toBeTruthy();
    expect(screen.getByText("Menu Song")).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.trackMenu.items.like })).toBeNull();
    expect(screen.queryByRole("button", { name: en.trackMenu.items.addToPlaylist })).toBeNull();
    expect(screen.getByRole("button", { name: en.trackMenu.items.goToArtist })).toBeTruthy();
    expect(screen.getByRole("button", { name: en.trackMenu.items.goToAlbum })).toBeTruthy();
    expect(screen.getByRole("button", { name: en.trackMenu.items.credits })).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: en.trackMenu.items.removeFromPlaylist }),
    ).toBeNull();
  });

  it("offers every item, remove included, for a full track in an own playlist", async () => {
    await setupMenu({}, { ownPlaylistId: "p1" });
    await openMenu();
    for (const label of Object.values(en.trackMenu.items)) {
      // Unlike replaces like; the AI row needs an active key (below).
      if (
        label === en.trackMenu.items.unlike ||
        label === en.trackMenu.items.askAi ||
        label === en.trackMenu.items.askAiSubtitle
      ) {
        continue;
      }
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
  });

  it("likes through the likes service and closes the sheet", async () => {
    const ctx = await setupMenu();
    await openMenu();
    await choose(en.trackMenu.items.like);
    expect(ctx.likes.setLiked).toHaveBeenCalledWith(
      {
        track_id: "t1",
        title: "Menu Song",
        artists: [
          { id: "ar1", name: "Ann" },
          { id: null, name: "Guest" },
        ],
        album: "Album",
        album_id: "al1",
        thumbnail_url: "test://img/t1",
        duration_seconds: 200,
      },
      true,
    );
    await waitFor(() => {
      expect(screen.queryByTestId("track-menu-sheet")).toBeNull();
    });
    await openMenu();
    expect(screen.getByRole("button", { name: en.trackMenu.items.unlike })).toBeTruthy();
  });

  it.each([
    ["rejected", { kind: "rejected", reason: "invalid_request" } as const],
    ["a storage failure", { kind: "storage_failure", cause: "write" } as const],
  ])("shows the error notice when the like is %s, then hides it", async (_name, outcome) => {
    jest.useFakeTimers({ advanceTimers: true });
    await setupMenu({ likeOutcome: () => Promise.resolve(outcome) });
    await openMenu();
    await choose(en.trackMenu.items.like);
    expect(await screen.findByText(en.common.error.generic)).toBeTruthy();
    await act(() => {
      jest.advanceTimersByTime(motion.duration.notice + 1);
    });
    expect(screen.queryByText(en.common.error.generic)).toBeNull();
  });

  it("shows the error notice as the snackbar on Android above the bottom inset, then hides it", async () => {
    Platform.OS = "android";
    jest.useFakeTimers({ advanceTimers: true });
    await setupMenu({
      likeOutcome: () => Promise.resolve({ kind: "rejected", reason: "invalid_request" }),
    });
    await openMenu();
    await choose(en.trackMenu.items.like);
    expect(await screen.findByText(en.common.error.generic)).toBeTruthy();
    const wrapper = within(screen.getByTestId("track-menu-notice"));
    const message = wrapper.getByText(en.common.error.generic);
    // The snackbar draws its message in the inverse tone; the inline row uses the primary one.
    expect(flatStyle(message.props.style)).toMatchObject({ color: color.text.inverse });
    expect(flatStyle(screen.getByTestId("track-menu-notice").props.style)).toMatchObject({
      position: "absolute",
      bottom: 0 + spacing.md,
    });
    await act(() => {
      jest.advanceTimersByTime(motion.duration.notice + 1);
    });
    expect(screen.queryByText(en.common.error.generic)).toBeNull();
  });

  it("shows nothing when the like is pending", async () => {
    await setupMenu({ likeOutcome: () => Promise.resolve({ kind: "pending" }) });
    await openMenu();
    await choose(en.trackMenu.items.like);
    expect(screen.queryByText(en.common.error.generic)).toBeNull();
  });

  it("goes to the first artist and closes the sheet", async () => {
    const ctx = await setupMenu();
    await openMenu();
    await choose(en.trackMenu.items.goToArtist);
    expect(ctx.onOpenArtist).toHaveBeenCalledWith("ar1");
    await waitFor(() => {
      expect(screen.queryByTestId("track-menu-sheet")).toBeNull();
    });
  });

  it("draws a secondary artist without an id by name, with no link", async () => {
    await setupMenu();
    await openMenu();
    expect(screen.getByText("Ann, Guest")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Guest" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Guest" })).toBeNull();
  });

  it("goes to the album and closes the sheet", async () => {
    const ctx = await setupMenu();
    await openMenu();
    await choose(en.trackMenu.items.goToAlbum);
    expect(ctx.onOpenAlbum).toHaveBeenCalledWith("al1");
    await waitFor(() => {
      expect(screen.queryByTestId("track-menu-sheet")).toBeNull();
    });
  });

  it("removes from an own playlist", async () => {
    const ctx = await setupMenu({}, { ownPlaylistId: "p1" });
    await openMenu();
    await choose(en.trackMenu.items.removeFromPlaylist);
    expect(ctx.removeTrackFromPlaylist).toHaveBeenCalledWith("p1", "t1");
    await waitFor(() => {
      expect(screen.queryByTestId("track-menu-sheet")).toBeNull();
    });
    expect(screen.queryByText(en.common.error.generic)).toBeNull();
  });

  it("shows the error notice when the remove fails", async () => {
    await setupMenu(
      {
        removeTrackFromPlaylist: () =>
          Promise.resolve({ kind: "api_failure", reason: "playlist_not_found" }),
      },
      { ownPlaylistId: "p1" },
    );
    await openMenu();
    await choose(en.trackMenu.items.removeFromPlaylist);
    expect(await screen.findByText(en.common.error.generic)).toBeTruthy();
  });

  it("opens the report form with the track's title from the menu", async () => {
    await setupMenu();
    await openMenu();
    await choose(en.trackMenu.items.report);
    await waitFor(() => {
      expect(screen.queryByTestId("track-menu-sheet")).toBeNull();
    });
    expect(screen.getByText("About: Menu Song")).toBeTruthy();
  });

  it("keeps the menu drawn while it closes and opens the picker only once it has closed", async () => {
    const motionHold = holdSheetMotion();
    try {
      await setupMenu();
      await openMenu();
      await motionHold.finishAll();
      await choose(en.trackMenu.items.addToPlaylist);
      expect(screen.getByTestId("track-menu-sheet")).toBeTruthy();
      expect(screen.queryByTestId("playlist-picker")).toBeNull();
      await motionHold.finishAll();
      expect(await screen.findByTestId("playlist-picker")).toBeTruthy();
      expect(screen.queryByTestId("track-menu-sheet")).toBeNull();
    } finally {
      motionHold.restore();
    }
  });

  it("takes no touches while the menu closes, so a second press on a row cannot repeat its action", async () => {
    const motionHold = holdSheetMotion();
    try {
      const ctx = await setupMenu();
      await openMenu();
      await motionHold.finishAll();
      expect(screen.getByTestId("sheet-container").props.pointerEvents).toBe("auto");
      await choose(en.trackMenu.items.goToArtist);
      expect(screen.getByTestId("track-menu-sheet")).toBeTruthy();
      expect(screen.getByTestId("sheet-container").props.pointerEvents).toBe("none");
      expect(ctx.onOpenArtist).toHaveBeenCalledTimes(1);
      await motionHold.finishAll();
    } finally {
      motionHold.restore();
    }
  });

  it("offers no AI row without an active key", async () => {
    await setupMenu();
    await openMenu();
    expect(screen.queryByRole("button", { name: en.trackMenu.items.askAi })).toBeNull();
    expect(screen.queryByText(en.trackMenu.items.askAiSubtitle)).toBeNull();
  });

  it("sends the report with the track attached", async () => {
    const ctx = await setupMenu();
    await openMenu();
    await choose(en.trackMenu.items.report);
    await screen.findByLabelText(en.bugReports.form.description);
    await choose(en.bugReports.categories.ui);
    await fireEvent.changeText(
      screen.getByLabelText(en.bugReports.form.description),
      "The cover is cut",
    );
    await fireEvent.press(screen.getByRole("button", { name: en.bugReports.form.send }));
    expect(ctx.createBugReport).toHaveBeenCalledWith({
      category: "ui",
      description: "The cover is cut",
      entity: { type: "track", id: "t1" },
    });
  });
});

describe("the AI row of the track menu", () => {
  const withKey = () => {
    const ai = activeAi();
    return { aiKeyStore: ai.aiKeyStore, storage: ai.storage };
  };
  const askRow = () => screen.findByRole("button", { name: en.trackMenu.items.askAi });
  const closeMenu = () => fireEvent.press(screen.getByLabelText(en.trackMenu.close));

  it("is the first row, highlighted, with its subtitle, only with an active key", async () => {
    await setupMenu(withKey());
    await openMenu();
    const row = await askRow();
    expect(screen.getByText(en.trackMenu.items.askAiSubtitle)).toBeTruthy();
    const sheet = screen.getByTestId("track-menu-sheet");
    const labels = within(sheet)
      .getAllByRole("button")
      .map((button) => button.props.accessibilityLabel as string);
    expect(labels[0]).toBe(en.trackMenu.items.askAi);
    expect(labels[1]).toBe(en.trackMenu.items.like);
    expect(within(row).getByTestId("ask-ai-fill")).toBeTruthy();
  });

  it("opens the chat about that track and closes the sheet", async () => {
    const ctx = await setupMenu(withKey());
    await openMenu();
    await fireEvent.press(await askRow());
    expect(ctx.openChat).toHaveBeenCalledWith({ track: fullTrack });
    await waitFor(() => {
      expect(screen.queryByTestId("track-menu-sheet")).toBeNull();
    });
  });

  it("hands the track to the screen's own action instead when it passes one", async () => {
    const onAskAi = jest.fn<(track: typeof fullTrack) => void>();
    const ctx = await setupMenu(withKey(), { onAskAi });
    await openMenu();
    await fireEvent.press(await askRow());
    expect(onAskAi).toHaveBeenCalledWith(fullTrack);
    expect(ctx.openChat).not.toHaveBeenCalled();
  });

  it("animates its icon the first time the menu opens and writes the flag, and stays still after", async () => {
    const options = withKey();
    await setupMenu(options);
    await openMenu();
    await askRow();
    expect(await screen.findByTestId("ask-ai-glow")).toBeTruthy();
    expect(screen.getAllByTestId("ask-ai-star")).toHaveLength(3);
    await waitFor(async () => {
      expect(await options.storage.get("beatly-ai-menu-intro")).toBe("seen");
    });
    await closeMenu();
    await waitFor(() => {
      expect(screen.queryByTestId("track-menu-sheet")).toBeNull();
    });
    await openMenu();
    await askRow();
    expect(screen.queryByTestId("ask-ai-glow")).toBeNull();
    expect(screen.queryByTestId("ask-ai-star")).toBeNull();
    expect(screen.queryByTestId("ask-ai-shine")).toBeNull();
  });

  it("stays still when the flag was already stored", async () => {
    const options = withKey();
    await options.storage.set("beatly-ai-menu-intro", "seen");
    await setupMenu(options);
    await openMenu();
    await askRow();
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByTestId("ask-ai-glow")).toBeNull();
  });
});
