// apps/mobile/test/screens/library/LibraryScreen.test.tsx
//
// Tests for the library tab.
//
// Tested:
// - LibraryScreen
// - CreatePlaylistSheet
//
// What is covered:
// - loading, the liked entry first then the rest in the API's order, the next page, the empty message, the generic error with retry
// - own playlists named after the profile (username, display name, or the kind alone when it fails)
// - creating a playlist, the disabled and too-long name states, the inline failure, an omitted description, cancel, es
// - an own AI playlist (cover not null on a user entry) drawn with Beatly and its cover, one with cover null unchanged
// - a saved album opens the album, a playlist entry does not
// - a saved artist drawn with a round photo and the Artist meta, opening the artist
// - the all and artists filter chips: the artists list asked with kind artist from the first page, its empty state without a retry, its error with retry, es
// - the sheet attached to the bottom and side edges, its content 34 above the bottom edge inside a native tab (the window's inset, not the tab's 83)
// - the create sheet keeping the typed name while it closes and clearing it once closed
// - the avatar drawn in the shared tab header, with the title and a create button of layout.controlHeight
// - the window's top inset passed to the header
//
// Run with: pnpm --filter @beatly/mobile test -- LibraryScreen
//
// SEE: apps/mobile/src/screens/library/LibraryScreen.tsx

import { layout, radius } from "@beatly/ui";
import type { HttpOutcome, LibraryEntry, PageResult } from "@beatly/core";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";

import { i18n } from "../../../src/adapters/i18n.ts";
import { resources } from "../../../src/i18n/resources.ts";
import { LibraryScreen } from "../../../src/screens/library/LibraryScreen.tsx";
import {
  artistEntryFixture,
  createdPlaylistFixture,
  likedEntryFixture,
  makeCore,
  ownPlaylistEntryFixture,
  pageOf,
  profileFixture,
  savedAlbumEntryFixture,
  savedPlaylistEntryFixture,
  stateFlag,
  successOf,
  Wrapper,
} from "../../helpers/core.tsx";
import { expectSheetOverWindow, Insets, windowMetrics } from "../../helpers/insets.tsx";
import { flatStyle } from "../../helpers/flatStyle.ts";
import { expectNoRowSeparator } from "../../helpers/rowSpacing.ts";
import { holdSheetMotion } from "../../helpers/sheetMotion.ts";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

afterEach(async () => {
  mockPush.mockClear();
  await i18n.changeLanguage("en");
});

const en = resources.en;

type Options = Parameters<typeof makeCore>[0];

async function setup(options: Options = {}, tab = false) {
  const ctx = makeCore(options);
  await render(
    <Wrapper core={ctx.core}>
      <Insets tab={tab}>
        <LibraryScreen />
      </Insets>
    </Wrapper>,
  );
  return ctx;
}

function full(
  items: LibraryEntry[] = [
    likedEntryFixture,
    ownPlaylistEntryFixture,
    savedAlbumEntryFixture,
    savedPlaylistEntryFixture,
  ],
) {
  return () => Promise.resolve(pageOf(items));
}

function ownRow() {
  const row = screen.getAllByTestId("library-entry")[1];
  if (row === undefined) throw new Error("no own playlist row");
  return within(row);
}

async function openSheet() {
  await screen.findByText(en.library.liked);
  await fireEvent.press(screen.getByRole("button", { name: en.library.create.open }));
  return screen.findByText(en.library.create.title);
}

describe("LibraryScreen", () => {
  it("attaches the sheet to the bottom and side edges with its content the window's bottom inset above the edge inside a native tab", async () => {
    await setup({}, true);
    await openSheet();
    expectSheetOverWindow({ top: false });
  });

  it("draws the loading state while the library loads", async () => {
    await setup({ listLibrary: () => new Promise(() => undefined) });
    expect(screen.getByLabelText(en.common.loading)).toBeTruthy();
  });

  it("draws the placeholder for a saved album without an image", async () => {
    await setup({
      listLibrary: full([
        likedEntryFixture,
        { ...savedAlbumEntryFixture, thumbnail_url: null, image: null },
      ]),
    });
    await screen.findByText("Saved album");
    const row = screen.getAllByTestId("library-entry")[1];
    if (row === undefined) throw new Error("no album row");
    expect(within(row).getByTestId("cover-placeholder")).toBeTruthy();
    expect(within(row).queryByTestId("cover-single")).toBeNull();
  });

  it("draws the liked entry first, then the rest in the API's order", async () => {
    await setup({ listLibrary: full() });
    await screen.findByText(en.library.liked);
    const rows = screen.getAllByTestId("library-entry");
    expect(rows).toHaveLength(4);
    const at = (index: number) => {
      const row = rows[index];
      if (row === undefined) throw new Error(`no row ${String(index)}`);
      return within(row);
    };
    const [liked, own, album, saved] = [at(0), at(1), at(2), at(3)];
    expect(liked.getByText(en.library.liked)).toBeTruthy();
    expect(liked.getByText("Playlist")).toBeTruthy();
    expect(liked.getByTestId("cover-tile")).toBeTruthy();
    expect(own.getByText("Road trip")).toBeTruthy();
    expect(await own.findByText("Playlist · maxi_23")).toBeTruthy();
    expect(own.getByTestId("cover-mosaic")).toBeTruthy();
    const cells = own.getByTestId("cover-mosaic").props.children as {
      props: { source: unknown };
    }[];
    expect(cells.map((cell) => cell.props.source)).toEqual(
      ownPlaylistEntryFixture.mosaic.map((image) => ({ uri: image.small })),
    );
    expect(album.getByText("Saved album")).toBeTruthy();
    expect(album.getByText("Album · Some artist")).toBeTruthy();
    expect(album.getByTestId("cover-single")).toBeTruthy();
    expect(saved.getByText("Saved playlist")).toBeTruthy();
    expect(saved.getByText("Playlist")).toBeTruthy();
    expect(screen.queryByText(en.library.empty)).toBeNull();
  });

  it("draws the display name for own playlists when there is no username", async () => {
    await setup({
      listLibrary: full(),
      getMyProfile: () =>
        Promise.resolve(successOf({ ...profileFixture, username: null, display_name: "Maxi" })),
    });
    await screen.findByText(en.library.liked);
    const own = ownRow();
    expect(await own.findByText("Playlist · Maxi")).toBeTruthy();
  });

  it("draws only the kind for own playlists when the profile fails", async () => {
    await setup({
      listLibrary: full(),
      getMyProfile: () => Promise.resolve({ kind: "api_failure", reason: "profile_not_found" }),
    });
    await screen.findByText(en.library.liked);
    const own = ownRow();
    expect(own.getByText("Road trip")).toBeTruthy();
    expect(own.getByText("Playlist")).toBeTruthy();
    expect(own.queryByText(/·/)).toBeNull();
  });

  it("loads the next page at the end of the list", async () => {
    const ctx = await setup({
      listLibrary: (cursor) =>
        Promise.resolve(
          cursor === null
            ? pageOf([likedEntryFixture], { has_more: true, next_cursor: "c1" })
            : pageOf([savedAlbumEntryFixture]),
        ),
    });
    await screen.findByText(en.library.liked);
    await fireEvent(screen.getByTestId("library-list"), "onEndReached");
    expect(await screen.findByText("Saved album")).toBeTruthy();
    expect(ctx.listLibrary).toHaveBeenLastCalledWith("c1");
  });

  it("draws the list with no separator between its rows", async () => {
    await setup();
    await screen.findByText(en.library.liked);
    expectNoRowSeparator(screen.getByTestId("library-list"));
  });

  it("draws the liked entry and the empty message when the library has nothing else", async () => {
    await setup();
    expect(await screen.findByText(en.library.liked)).toBeTruthy();
    expect(screen.getByText(en.library.empty)).toBeTruthy();
    expect(screen.queryByText(en.common.error.generic)).toBeNull();
  });

  it.each<[string, HttpOutcome<PageResult<never>>, string]>([
    [
      "an api failure",
      { kind: "api_failure", reason: "upstream_error" },
      en.common.error.server.title,
    ],
    [
      "a transport failure",
      { kind: "transport_failure", cause: "timeout" },
      en.common.error.slow.title,
    ],
  ])("draws the error with its cause and retry on %s", async (_name, outcome, title) => {
    const ctx = await setup({ listLibrary: () => Promise.resolve(outcome) });
    expect(await screen.findByText(title)).toBeTruthy();
    await fireEvent.press(screen.getByText(en.common.retry));
    await waitFor(() => {
      expect(ctx.listLibrary).toHaveBeenCalledTimes(2);
    });
  });

  it("creates a playlist and shows it in the list", async () => {
    const created = { ...ownPlaylistEntryFixture, id: "p9", title: "New one" };
    let calls = 0;
    const ctx = await setup({
      listLibrary: () => {
        calls += 1;
        return Promise.resolve(
          pageOf(calls === 1 ? [likedEntryFixture] : [likedEntryFixture, created]),
        );
      },
      createPlaylist: () =>
        Promise.resolve({ kind: "success", data: createdPlaylistFixture, maxAgeSeconds: 0 }),
    });
    await openSheet();
    await fireEvent.changeText(screen.getByLabelText(en.library.create.name), "  New one  ");
    await fireEvent.changeText(screen.getByLabelText(en.library.create.description), "  Fresh  ");
    await fireEvent(screen.getByLabelText(en.library.create.public), "valueChange", true);
    await fireEvent.press(screen.getByRole("button", { name: en.library.create.submit }));
    await waitFor(() => {
      expect(screen.queryByText(en.library.create.title)).toBeNull();
    });
    expect(ctx.createPlaylist).toHaveBeenCalledWith({
      title: "New one",
      description: "Fresh",
      is_public: true,
    });
    expect(await screen.findByText("New one")).toBeTruthy();
  });

  it.each(["", "   "])("keeps Create disabled while the name is %j", async (name) => {
    await setup();
    await openSheet();
    await fireEvent.changeText(screen.getByLabelText(en.library.create.name), name);
    expect(
      stateFlag(screen.getByRole("button", { name: en.library.create.submit }), "disabled"),
    ).toBe(true);
  });

  it("shows the too-long error inline above 200 characters", async () => {
    await setup();
    await openSheet();
    const field = screen.getByLabelText(en.library.create.name);
    await fireEvent.changeText(field, "a".repeat(201));
    expect(screen.getByText("Use 200 characters or fewer")).toBeTruthy();
    expect(
      stateFlag(screen.getByRole("button", { name: en.library.create.submit }), "disabled"),
    ).toBe(true);
    await fireEvent.changeText(field, "a".repeat(200));
    expect(screen.queryByText("Use 200 characters or fewer")).toBeNull();
    expect(
      stateFlag(screen.getByRole("button", { name: en.library.create.submit }), "disabled"),
    ).toBeFalsy();
  });

  it.each<[string, HttpOutcome<never>]>([
    ["an api failure", { kind: "api_failure", reason: "invalid_request" }],
    ["a transport failure", { kind: "transport_failure", cause: "network" }],
  ])(
    "shows the generic error inline and keeps the sheet open when creation fails with %s",
    async (_name, outcome) => {
      await setup({ createPlaylist: () => Promise.resolve(outcome) });
      await openSheet();
      await fireEvent.changeText(screen.getByLabelText(en.library.create.name), "Mine");
      await fireEvent.press(screen.getByRole("button", { name: en.library.create.submit }));
      expect(await screen.findByText(en.common.error.generic)).toBeTruthy();
      expect(screen.getByText(en.library.create.title)).toBeTruthy();
      expect(screen.getByDisplayValue("Mine")).toBeTruthy();
    },
  );

  it("omits the description when it is left empty", async () => {
    const ctx = await setup();
    await openSheet();
    await fireEvent.changeText(screen.getByLabelText(en.library.create.name), "Mine");
    await fireEvent.changeText(screen.getByLabelText(en.library.create.description), "   ");
    await fireEvent.press(screen.getByRole("button", { name: en.library.create.submit }));
    await waitFor(() => {
      expect(ctx.createPlaylist).toHaveBeenCalledWith({ title: "Mine", is_public: false });
    });
  });

  it("closes the sheet and clears the form on cancel", async () => {
    await setup();
    await openSheet();
    await fireEvent.changeText(screen.getByLabelText(en.library.create.name), "Mine");
    await fireEvent.press(screen.getByRole("button", { name: en.library.create.cancel }));
    await waitFor(() => {
      expect(screen.queryByText(en.library.create.title)).toBeNull();
    });
    await fireEvent.press(screen.getByRole("button", { name: en.library.create.open }));
    expect(await screen.findByText(en.library.create.title)).toBeTruthy();
    expect(screen.getByLabelText(en.library.create.name).props.value).toBe("");
  });

  it("keeps the typed name while the create sheet closes and clears it once closed", async () => {
    const motionHold = holdSheetMotion();
    try {
      await setup();
      await openSheet();
      await motionHold.finishAll();
      await fireEvent.changeText(screen.getByLabelText(en.library.create.name), "Mine");
      await fireEvent.press(screen.getByRole("button", { name: en.library.create.cancel }));
      expect(screen.getByLabelText(en.library.create.name).props.value).toBe("Mine");
      await motionHold.finishAll();
      await fireEvent.press(screen.getByRole("button", { name: en.library.create.open }));
      await motionHold.finishAll();
      expect(await screen.findByText(en.library.create.title)).toBeTruthy();
      expect(screen.getByLabelText(en.library.create.name).props.value).toBe("");
    } finally {
      motionHold.restore();
    }
  });

  it("draws the title, the liked entry and the empty message in Spanish", async () => {
    await i18n.changeLanguage("es");
    await setup();
    expect(await screen.findByText(resources.es.library.liked)).toBeTruthy();
    expect(screen.getByText(resources.es.library.title)).toBeTruthy();
    expect(screen.getByText(resources.es.library.empty)).toBeTruthy();
  });

  it("passes the window's top inset to the tab header", async () => {
    await setup({}, true);
    expect(flatStyle(screen.getByTestId("tab-header").props.style).marginTop).toBe(
      layout.statusBarContent - windowMetrics.insets.top,
    );
  });

  it("draws the avatar in the shared tab header", async () => {
    await setup();
    const header = within(screen.getByTestId("tab-header"));
    expect(header.getByRole("button", { name: en.common.account.open })).toBeTruthy();
    expect(header.getByText(en.library.title)).toBeTruthy();
    const create = header.getByRole("button", { name: en.library.create.open });
    expect(flatStyle(create.props.style)).toMatchObject({
      width: layout.controlHeight,
      height: layout.controlHeight,
    });
  });

  it("opens a saved album", async () => {
    await setup({ listLibrary: full() });
    await fireEvent.press(await screen.findByRole("button", { name: "Saved album" }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/album/[id]", params: { id: "a1" } });
  });

  it("opens liked, an own playlist and a saved genre playlist with their source", async () => {
    await setup({ listLibrary: full() });
    await fireEvent.press(await screen.findByRole("button", { name: en.library.liked }));
    await fireEvent.press(screen.getByRole("button", { name: "Road trip" }));
    await fireEvent.press(screen.getByRole("button", { name: "Saved playlist" }));
    expect(mockPush).toHaveBeenNthCalledWith(1, {
      pathname: "/playlist/[id]",
      params: { id: "liked", source: "liked" },
    });
    expect(mockPush).toHaveBeenNthCalledWith(2, {
      pathname: "/playlist/[id]",
      params: { id: "p1", source: "user" },
    });
    expect(mockPush).toHaveBeenNthCalledWith(3, {
      pathname: "/playlist/[id]",
      params: { id: "gp1", source: "genre" },
    });
  });

  it("does not open a playlist with another source", async () => {
    await setup({
      listLibrary: full([{ ...savedPlaylistEntryFixture, source: "external" }]),
    });
    await screen.findByText("Saved playlist");
    expect(screen.queryByRole("button", { name: "Saved playlist" })).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("draws a saved artist with a round photo and the Artist meta in the whole library", async () => {
    await setup({ listLibrary: full([likedEntryFixture, artistEntryFixture]) });
    await screen.findByText("Test Artist");
    const row = screen.getAllByTestId("library-entry")[1];
    if (row === undefined) throw new Error("no artist row");
    expect(within(row).getByText("Artist")).toBeTruthy();
    const photo = within(row).getByTestId("cover-single");
    expect(flatStyle(photo.parent?.props.style).borderRadius).toBe(radius.full);
  });

  it("opens the artist from its row", async () => {
    await setup({ listLibrary: full([likedEntryFixture, artistEntryFixture]) });
    await fireEvent.press(await screen.findByRole("button", { name: "Test Artist" }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/artist/[id]", params: { id: "ar1" } });
  });

  it("switches to the artists filter and asks for kind artist from the first page", async () => {
    const ctx = await setup({
      listLibrary: (_cursor, kind) =>
        Promise.resolve(pageOf(kind === "artist" ? [artistEntryFixture] : [likedEntryFixture])),
    });
    await screen.findByText(en.library.liked);
    expect(screen.getByRole("button", { name: en.library.filters.all })).toBeTruthy();
    await fireEvent.press(screen.getByText(en.library.filters.artists));
    expect(await screen.findByText("Test Artist")).toBeTruthy();
    expect(ctx.listLibrary).toHaveBeenLastCalledWith(null, "artist");
    expect(screen.queryByText(en.library.liked)).toBeNull();
    expect(
      stateFlag(screen.getByRole("button", { name: en.library.filters.artists }), "selected"),
    ).toBe(true);
  });

  it("draws the artists empty state for an empty artists list, without a retry", async () => {
    await setup({
      listLibrary: (_cursor, kind) =>
        Promise.resolve(pageOf(kind === "artist" ? [] : [likedEntryFixture])),
    });
    await screen.findByText(en.library.liked);
    await fireEvent.press(screen.getByText(en.library.filters.artists));
    expect(await screen.findByText(en.library.emptyArtists)).toBeTruthy();
    expect(screen.queryByText(en.common.retry)).toBeNull();
    expect(screen.queryByText(en.common.error.generic)).toBeNull();
  });

  it("draws the generic error with retry when the artists list fails, and retries", async () => {
    const ctx = await setup({
      listLibrary: (_cursor, kind) =>
        Promise.resolve(
          kind === "artist"
            ? { kind: "transport_failure", cause: "timeout" }
            : pageOf([likedEntryFixture]),
        ),
    });
    await screen.findByText(en.library.liked);
    await fireEvent.press(screen.getByText(en.library.filters.artists));
    expect(await screen.findByText(en.common.error.slow.title)).toBeTruthy();
    await fireEvent.press(screen.getByText(en.common.retry));
    await waitFor(() => {
      expect(
        ctx.listLibrary.mock.calls.filter(([, kind]) => kind === "artist").length,
      ).toBeGreaterThanOrEqual(2);
    });
  });

  it("draws the filter chips and the Artist meta in Spanish", async () => {
    await i18n.changeLanguage("es");
    await setup({ listLibrary: full([likedEntryFixture, artistEntryFixture]) });
    expect(await screen.findByText(resources.es.library.filters.all)).toBeTruthy();
    expect(screen.getByText(resources.es.library.filters.artists)).toBeTruthy();
    expect(screen.getByText(resources.es.library.kind.artist)).toBeTruthy();
  });

  it("draws an own AI playlist (source user, cover not null) with Beatly as its owner and its cover", async () => {
    const ai = {
      ...ownPlaylistEntryFixture,
      id: "pai",
      title: "Night drive",
      cover: { family: "noche", hue: 5 },
    } as const;
    await setup({ listLibrary: full([likedEntryFixture, ai, ownPlaylistEntryFixture]) });
    const [, aiRow, plainRow] = await screen.findAllByTestId("library-entry");
    if (aiRow === undefined || plainRow === undefined) throw new Error("rows missing");
    expect(within(aiRow).getByText("Playlist · Beatly")).toBeTruthy();
    expect(within(aiRow).getByTestId("cover-ai")).toBeTruthy();
    expect(within(aiRow).queryByTestId("cover-mosaic")).toBeNull();
    expect(within(plainRow).queryByTestId("cover-ai")).toBeNull();
    expect(await within(plainRow).findByText("Playlist · maxi_23")).toBeTruthy();
  });
});
