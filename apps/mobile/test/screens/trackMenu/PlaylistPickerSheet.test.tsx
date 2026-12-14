// apps/mobile/test/screens/trackMenu/PlaylistPickerSheet.test.tsx
//
// Tests for the playlist picker sheet.
//
// Tested:
// - PlaylistPickerSheet, opened from the track menu
//
// What is covered:
// - loading, the error with retry, the empty message under the new playlist row
// - an AI playlist drawn with its family cover, a plain one with its mosaic
// - the playlists that hold the track checked and ignoring a press on them
// - adding to another playlist: the confirmation, then the sheet closes; track_already_in_playlist counted as added
// - the generic error inline with the sheet open when the add fails
// - creating a new playlist with the track: create disabled until a valid name, the trimmed title sent
// - the sheet attached to the bottom and side edges, its content 34 above the bottom edge inside a native tab (the window's inset, not the tab's 83)
//
// Run with: pnpm --filter @beatly/mobile test -- PlaylistPickerSheet
//
// SEE: apps/mobile/src/screens/trackMenu/PlaylistPickerSheet.tsx

import type { PlaylistListItem } from "@beatly/core";
import { motion } from "@beatly/ui";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { resources } from "../../../src/i18n/resources.ts";
import { pageOf, playlistFixture, stateFlag } from "../../helpers/core.tsx";
import { expectSheetOverWindow } from "../../helpers/insets.tsx";
import { expectFlushRows, expectNoRowSeparator } from "../../helpers/rowSpacing.ts";
import { setupMenu } from "./trackMenuHelpers.tsx";

const en = resources.en;
const second: PlaylistListItem = { ...playlistFixture, id: "p2", title: "Gym" };

afterEach(() => {
  jest.useRealTimers();
});

async function openPicker(
  options: Parameters<typeof setupMenu>[0] = {},
  host: Parameters<typeof setupMenu>[1] = {},
) {
  const ctx = await setupMenu(options, host);
  await fireEvent.press(screen.getByRole("button", { name: en.trackMenu.more }));
  await fireEvent.press(screen.getByRole("button", { name: en.trackMenu.items.addToPlaylist }));
  // The menu slides down before the next sheet slides up.
  await waitFor(() => {
    expect(screen.queryByTestId("track-menu-sheet")).toBeNull();
  });
  return ctx;
}

const lists = {
  listPlaylists: () => Promise.resolve(pageOf([playlistFixture, second])),
};

describe("the playlist picker", () => {
  it("attaches the sheet to the bottom and side edges with its content the window's bottom inset above the edge inside a native tab", async () => {
    await openPicker({}, { tab: true });
    expectSheetOverWindow({ top: true });
  });

  it("draws loading while the playlists load", async () => {
    await openPicker({ listPlaylists: () => new Promise<never>(() => undefined) });
    expect(screen.getByRole("progressbar", { name: en.common.loading })).toBeTruthy();
    expect(screen.getByText(en.trackMenu.picker.title)).toBeTruthy();
  });

  it("draws the error with retry", async () => {
    const ctx = await openPicker({
      listPlaylists: () => Promise.resolve({ kind: "transport_failure", cause: "network" }),
    });
    expect(await screen.findByText(en.common.error.offline.title)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: en.common.retry }));
    expect(ctx.listPlaylists).toHaveBeenCalledTimes(2);
  });

  it("draws the empty message under the new playlist row", async () => {
    await openPicker({ listPlaylists: () => Promise.resolve(pageOf<PlaylistListItem>([])) });
    expect(await screen.findByText(en.trackMenu.picker.empty)).toBeTruthy();
    expect(screen.getByRole("button", { name: en.trackMenu.picker.newPlaylist })).toBeTruthy();
  });

  it("puts no gap between the new playlist row and the playlists, nor a separator in the list", async () => {
    await openPicker(lists);
    await screen.findByText("Gym");
    expectFlushRows(screen.getByTestId("picker-rows"));
    expectNoRowSeparator(screen.getByTestId("picker-list"));
  });

  it("checks the playlists that hold the track and ignores a tap on them", async () => {
    const ctx = await openPicker({
      ...lists,
      listPlaylistsWithTrack: () =>
        Promise.resolve({ kind: "success", maxAgeSeconds: 0, data: { playlist_ids: ["p1"] } }),
    });
    expect(await screen.findByText("Gym")).toBeTruthy();
    expect(screen.getByLabelText(en.trackMenu.picker.inPlaylist)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Road trip" })).toBeNull();
    expect(screen.getByTestId("picker-held-p1")).toBeTruthy();
    expect(ctx.addTrackToPlaylist).not.toHaveBeenCalled();
  });

  it("adds to another playlist, shows the confirmation, then closes", async () => {
    jest.useFakeTimers({ advanceTimers: true });
    const ctx = await openPicker(lists);
    await fireEvent.press(await screen.findByRole("button", { name: "Gym" }));
    expect(ctx.addTrackToPlaylist).toHaveBeenCalledWith(
      "p2",
      expect.objectContaining({ track_id: "t1", duration_seconds: 200 }),
    );
    expect(await screen.findByText("Added to Gym")).toBeTruthy();
    await act(() => {
      jest.advanceTimersByTime(motion.duration.notice + 1);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("playlist-picker")).toBeNull();
      expect(screen.queryByText("Added to Gym")).toBeNull();
    });
  });

  it("counts track_already_in_playlist as added", async () => {
    await openPicker({
      ...lists,
      addTrackToPlaylist: () =>
        Promise.resolve({ kind: "success", maxAgeSeconds: 0, data: { alreadyThere: true } }),
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Gym" }));
    expect(await screen.findByText("Added to Gym")).toBeTruthy();
  });

  it("shows the generic error and stays open when the add fails", async () => {
    await openPicker({
      ...lists,
      addTrackToPlaylist: () => Promise.resolve({ kind: "api_failure", reason: "upstream_error" }),
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Gym" }));
    expect(await screen.findByText(en.common.error.generic)).toBeTruthy();
    expect(screen.getByTestId("playlist-picker")).toBeTruthy();
    expect(screen.queryByText("Added to Gym")).toBeNull();
  });

  it("creates a new playlist with the track", async () => {
    const ctx = await openPicker(lists);
    await fireEvent.press(
      await screen.findByRole("button", { name: en.trackMenu.picker.newPlaylist }),
    );
    const create = screen.getByRole("button", { name: en.trackMenu.picker.create });
    expect(stateFlag(create, "disabled")).toBe(true);
    await fireEvent.changeText(screen.getByLabelText(en.trackMenu.picker.name), "  Night drive  ");
    await fireEvent.press(screen.getByRole("button", { name: en.trackMenu.picker.create }));
    expect(ctx.createPlaylistWithTrack).toHaveBeenCalledWith(
      "Night drive",
      expect.objectContaining({ track_id: "t1" }),
    );
    expect(await screen.findByText("Added to New one")).toBeTruthy();
  });

  it("draws an AI playlist with its family cover and a plain one with its mosaic", async () => {
    await openPicker({
      listPlaylists: () =>
        Promise.resolve(
          pageOf([
            playlistFixture,
            { ...second, source: "ai", cover: { family: "calma", hue: -5 } },
          ]),
        ),
    });
    expect(await screen.findByText("Gym")).toBeTruthy();
    expect(screen.getAllByTestId("cover-ai")).toHaveLength(1);
    expect(screen.getAllByTestId("cover-mosaic")).toHaveLength(1);
  });
});
