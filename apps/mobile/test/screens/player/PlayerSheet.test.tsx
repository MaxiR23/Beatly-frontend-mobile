// apps/mobile/test/screens/player/PlayerSheet.test.tsx
//
// Tests for the player's up next, lyrics and related sheet.
//
// Tested:
// - PlayerSheet through PlayerScreen, with UpNextTab, LyricsTab and RelatedTab
//
// What is covered:
// - the handle opening the sheet, the tab routes loading only once opened, the player's drag to close refused while it is open
// - the body drawn while the sheet is dragged up and while it closes, unmounted once the close ends or the spring back of a short handle drag ends, the body drag taking a downward drag again after a reopen or a track change
// - the system back and the accessibility escape closing the sheet first and the player next, no back handler while it is closed
// - the song row closing it, the cache per track across a close and a reopen
// - up next: the rest of the queue then the suggestions without the current track, the divider between the rest and the suggestions with autoplay on and none when either is empty, with autoplay off only the rest without the suggestions' loading or error and the expected empty state, a press jumping in the queue or playing the suggestions (under the source's first track after the source advanced), loading, error with retry, expected empty
// - up next: a track skipped as unavailable on this device (the core store) dimmed, not a button, without menu and announced, also when marked while drawn, a suggestion press starting the suggestions without it
// - lyrics: the playing line following the progress and centered, a press seeking, plain lyrics, null lyrics, loading, error with retry
// - related: songs, artists and albums, an empty section hidden, three empty lists, a song playing, an album or artist opening in the current tab, loading, error with retry
// - a more button on each up next and related row
// - the current track's row marked with the now playing bars: a later repeat in up next, and the track among the related songs
// - the handle's nudge: the first opening on a track bouncing it, a second opening on it and a track change while open not, an opening on another track bouncing it, none under reduce motion
// - the tabs: primary tabs across the full width on Android with no divider, switching the panel, the indicator in the cover's color mixed with white (the accent without a color), the pill with the gutter on iOS
// - es
//
// Run with: pnpm --filter @beatly/mobile test -- PlayerSheet
//
// SEE: apps/mobile/src/screens/player/PlayerSheet.tsx

import { AUTOPLAY_KEY } from "@beatly/core";
import type { HttpOutcome, PlayableTrack, TrackLyrics, TrackRelated, UpNext } from "@beatly/core";
import { color, layout, motion } from "@beatly/ui";
import { border, mixWithWhite } from "@beatly/ui/native";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Dimensions,
  FlatList,
  Platform,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { i18n } from "../../../src/adapters/i18n.ts";
import { resources } from "../../../src/i18n/resources.ts";
import { PlayerScreen } from "../../../src/screens/player/PlayerScreen.tsx";
import {
  makeCore,
  memoryStorage,
  noSheetNudge,
  relatedFixture,
  tiers,
  upNextFixture,
  Wrapper,
} from "../../helpers/core.tsx";
import { Insets } from "../../helpers/insets.tsx";
import { flatStyle } from "../../helpers/flatStyle.ts";
import { expectFlushRows, expectNoRowSeparator } from "../../helpers/rowSpacing.ts";

const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    back: mockBack,
    replace: mockReplace,
    push: mockPush,
    canGoBack: () => true,
  }),
}));

const spring = jest.spyOn(Animated, "spring");
const timing = jest.spyOn(Animated, "timing");
const bounced = () =>
  timing.mock.calls.some(([, config]) => config.toValue === -motion.handleNudge.first);
const scrollToIndex = jest
  .spyOn(FlatList.prototype, "scrollToIndex")
  .mockImplementation(() => undefined);
const height = Dimensions.get("window").height;
const en = resources.en;
const es = resources.es;
afterEach(async () => {
  Platform.OS = "ios";
  spring.mockClear();
  timing.mockClear();
  scrollToIndex.mockClear();
  mockBack.mockClear();
  mockReplace.mockClear();
  mockPush.mockClear();
  await i18n.changeLanguage("en");
});

const track = (id: string): PlayableTrack => ({
  trackId: id,
  title: `Song ${id}`,
  artists: [
    { id: "ar1", name: "Ann" },
    { id: "ar2", name: "Bob" },
  ],
  album: "Album",
  albumId: "a1",
  coverUrl: null,
  image: null,
  durationSeconds: 248,
});
const album = { kind: "album", id: "a1", name: "Test Album" } as const;

const ok = <T,>(data: T): HttpOutcome<T> => ({ kind: "success", data, maxAgeSeconds: 0 });
const failed = { kind: "transport_failure", cause: "network" } as const;
const pending = () => new Promise<never>(() => undefined);

async function setup(options: Parameters<typeof makeCore>[0] = {}, tracks = ["t1", "t2", "t3"]) {
  const ctx = makeCore({ sheetNudge: noSheetNudge, ...options });
  await render(
    <Wrapper core={ctx.core}>
      <Insets>
        <PlayerScreen />
      </Insets>
    </Wrapper>,
  );
  await act(async () => {
    await ctx.playback.playList(tracks.map(track), 0, album);
  });
  return ctx;
}

type Ctx = Awaited<ReturnType<typeof setup>>;

const openSheet = () => fireEvent.press(screen.getByRole("button", { name: en.player.sheet.open }));
const selectTab = (name: string) => fireEvent.press(screen.getByRole("tab", { name }));
const progress = (ctx: Ctx, position: number) =>
  act(() => {
    ctx.player.emit({
      type: "progress",
      positionSeconds: position,
      durationSeconds: 248,
      playing: true,
      buffering: false,
    });
  });

const touch = (from: number, to: number, t: number) => ({
  nativeEvent: { touches: [{}] },
  touchHistory: {
    numberActiveTouches: 1,
    indexOfSingleActiveTouch: 0,
    mostRecentTimeStamp: t,
    touchBank: [
      {
        touchActive: true,
        startPageX: 0,
        startPageY: from,
        startTimeStamp: t - 16,
        currentPageX: 0,
        currentPageY: to,
        currentTimeStamp: t,
        previousPageX: 0,
        previousPageY: from,
        previousTimeStamp: t - 16,
      },
    ],
  },
});

function call(testID: string, name: string): void {
  const handler: unknown = screen.getByTestId(testID).props[name];
  if (typeof handler !== "function") throw new Error(`no ${name}`);
  (handler as () => void)();
}

function captures(testID: string, event: unknown): unknown {
  const handler: unknown = screen.getByTestId(testID).props.onMoveShouldSetResponderCapture;
  if (typeof handler !== "function") throw new Error("no capture");
  return (handler as (event: unknown) => unknown)(event);
}

const panel = () => screen.getByTestId("player-sheet-panel", { includeHiddenElements: true });

describe("the handle and the sheet", () => {
  it("draws the song row's cover at the small tier", async () => {
    const ctx = await setup();
    await act(async () => {
      await ctx.playback.playList([{ ...track("t1"), image: tiers("t1") }], 0, album);
    });
    await openSheet();
    const sources = screen
      .getAllByTestId("cover-single")
      .map((node) => node.props.source as unknown);
    expect(sources).toContainEqual([{ uri: "test://img/t1/s" }]);
  });

  it("opens the sheet from the handle and loads no tab before it", async () => {
    const ctx = await setup();
    expect(ctx.getUpNext).not.toHaveBeenCalled();
    expect(panel().props.accessibilityElementsHidden).toBe(true);
    await openSheet();
    expect(panel().props.accessibilityElementsHidden).toBe(false);
    expect(screen.getByRole("tab", { name: en.player.sheet.tabs.upNext })).toBeTruthy();
    expect(screen.getByRole("tab", { name: en.player.sheet.tabs.lyrics })).toBeTruthy();
    expect(screen.getByRole("tab", { name: en.player.sheet.tabs.related })).toBeTruthy();
    expect(ctx.getUpNext).toHaveBeenCalledTimes(1);
    expect(ctx.getUpNext).toHaveBeenCalledWith("t1", album);
    expect(ctx.getLyrics).not.toHaveBeenCalled();
    expect(ctx.getRelated).not.toHaveBeenCalled();
  });

  it("refuses the player's drag to close while the sheet is open", async () => {
    await setup();
    expect(captures("player-drag", touch(0, motion.dragToClose.slop + 1, 20))).toBe(true);
    await openSheet();
    expect(captures("player-drag", touch(0, motion.dragToClose.slop + 1, 40))).toBe(false);
  });

  it("closes only the sheet on the system back, and the player on the next one", async () => {
    const add = jest.spyOn(BackHandler, "addEventListener");
    await setup();
    await openSheet();
    const press = add.mock.calls[0]?.[1];
    if (press === undefined) throw new Error("no back handler");
    let handled = false;
    await act(() => {
      handled = press({ type: "hardwareBackPress", timeStamp: 0 }) === true;
    });
    add.mockRestore();
    expect(handled).toBe(true);
    expect(spring).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: height }),
    );
    expect(panel().props.accessibilityElementsHidden).toBe(true);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("registers no back handler while the sheet is closed, so back reaches the route", async () => {
    const add = jest.spyOn(BackHandler, "addEventListener");
    await setup();
    expect(add).not.toHaveBeenCalled();
    await openSheet();
    expect(add).toHaveBeenCalledTimes(1);
    add.mockRestore();
  });

  it("closes only the sheet on the accessibility escape, and the player on the next one", async () => {
    await setup();
    await openSheet();
    await act(() => {
      call("player-drag", "onAccessibilityEscape");
    });
    expect(panel().props.accessibilityElementsHidden).toBe(true);
    expect(mockBack).not.toHaveBeenCalled();
    await act(() => {
      call("player-drag", "onAccessibilityEscape");
    });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("closes from the song row, springing the panel back and hiding it", async () => {
    await setup();
    await openSheet();
    await fireEvent.press(screen.getByRole("button", { name: en.player.sheet.close }));
    expect(spring).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: height }),
    );
    expect(panel().props.accessibilityElementsHidden).toBe(true);
  });

  it("draws the body while the handle is dragged up, before the sheet is open", async () => {
    const ctx = await setup();
    expect(screen.queryByTestId("player-sheet-upnext", { includeHiddenElements: true })).toBeNull();
    await act(() => {
      const event = touch(300, 290, 101);
      const handler: unknown = screen.getByTestId("player-sheet-handle-drag").props
        .onResponderGrant;
      (handler as (event: unknown) => void)(event);
    });
    expect(screen.getByTestId("player-sheet-upnext", { includeHiddenElements: true })).toBeTruthy();
    expect(ctx.getUpNext).toHaveBeenCalledWith("t1", album);
  });

  it("unmounts the body when the spring back of a short handle drag ends", async () => {
    await setup();
    let done: ((result: { finished: boolean }) => void) | undefined;
    spring.mockImplementationOnce(
      () =>
        ({
          start: (next?: (result: { finished: boolean }) => void) => {
            done = next;
          },
        }) as unknown as Animated.CompositeAnimation,
    );
    const handle = (name: string, event: unknown) =>
      act(() => {
        const handler: unknown = screen.getByTestId("player-sheet-handle-drag").props[name];
        (handler as (event: unknown) => void)(event);
      });
    await handle("onResponderGrant", touch(300, 300, 101));
    await handle("onResponderMove", touch(300, 290, 5101));
    expect(screen.getByTestId("player-sheet-upnext", { includeHiddenElements: true })).toBeTruthy();
    await handle("onResponderRelease", touch(300, 290, 5101));
    expect(screen.getByTestId("player-sheet-upnext", { includeHiddenElements: true })).toBeTruthy();
    await act(() => {
      done?.({ finished: true });
    });
    expect(screen.queryByTestId("player-sheet-upnext", { includeHiddenElements: true })).toBeNull();
  });

  it("keeps the body while the sheet closes and unmounts it when the close ends", async () => {
    await setup();
    await openSheet();
    await screen.findByText("Up u2");
    let done: ((result: { finished: boolean }) => void) | undefined;
    spring.mockImplementationOnce(
      () =>
        ({
          start: (next?: (result: { finished: boolean }) => void) => {
            done = next;
          },
        }) as unknown as Animated.CompositeAnimation,
    );
    await fireEvent.press(screen.getByRole("button", { name: en.player.sheet.close }));
    expect(spring).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: height }),
    );
    expect(screen.getByTestId("player-sheet-upnext", { includeHiddenElements: true })).toBeTruthy();
    await act(() => {
      done?.({ finished: true });
    });
    expect(screen.queryByTestId("player-sheet-upnext", { includeHiddenElements: true })).toBeNull();
  });

  it("takes the body drag again after a reopen following a scroll of the list", async () => {
    await setup();
    await openSheet();
    await screen.findByText("Up u2");
    const slop = motion.dragToClose.slop;
    await fireEvent.scroll(screen.getByTestId("player-sheet-upnext"), {
      nativeEvent: { contentOffset: { y: 100 } },
    });
    expect(captures("player-sheet-body-drag", touch(0, slop + 1, 20))).toBe(false);
    spring.mockImplementationOnce(
      () =>
        ({
          start: (done?: (result: { finished: boolean }) => void) => {
            done?.({ finished: true });
          },
        }) as unknown as Animated.CompositeAnimation,
    );
    await fireEvent.press(screen.getByRole("button", { name: en.player.sheet.close }));
    await openSheet();
    await screen.findByText("Up u2");
    expect(captures("player-sheet-body-drag", touch(0, slop + 1, 40))).toBe(true);
  });

  it("takes the body drag again when the lyrics of a new track load after a scroll", async () => {
    const ctx = await setup();
    await openSheet();
    await selectTab(en.player.sheet.tabs.lyrics);
    await screen.findByText("Line one");
    const slop = motion.dragToClose.slop;
    await fireEvent.scroll(screen.getByTestId("player-sheet-lyrics"), {
      nativeEvent: { contentOffset: { y: 100 } },
    });
    expect(captures("player-sheet-body-drag", touch(0, slop + 1, 20))).toBe(false);
    await act(async () => {
      await ctx.playback.skipTo(1);
    });
    await waitFor(() => {
      expect(ctx.getLyrics).toHaveBeenCalledWith("t2");
      expect(captures("player-sheet-body-drag", touch(0, slop + 1, 40))).toBe(true);
    });
  });

  it("pauses from the sheet's own play button", async () => {
    const ctx = await setup();
    await progress(ctx, 1);
    await openSheet();
    await fireEvent.press(screen.getByRole("button", { name: en.player.pause }));
    expect(ctx.playback.getState().status).toBe("paused");
  });

  it("does not ask the API again on a reopen while the outcome is fresh", async () => {
    const ctx = await setup({
      getUpNext: () => Promise.resolve({ kind: "success", data: upNextFixture, maxAgeSeconds: 60 }),
    });
    await openSheet();
    await screen.findByText("Up u2");
    await fireEvent.press(screen.getByRole("button", { name: en.player.sheet.close }));
    await openSheet();
    expect(await screen.findByText("Up u2")).toBeTruthy();
    expect(ctx.getUpNext).toHaveBeenCalledTimes(1);
  });

  it("draws the sheet in Spanish", async () => {
    await i18n.changeLanguage("es");
    await setup({ getRelated: () => Promise.resolve(ok({ songs: [], artists: [], albums: [] })) });
    await fireEvent.press(screen.getByRole("button", { name: es.player.sheet.open }));
    expect(screen.getByRole("tab", { name: es.player.sheet.tabs.upNext })).toBeTruthy();
    await selectTab(es.player.sheet.tabs.related);
    expect(await screen.findByText(es.player.sheet.relatedEmpty)).toBeTruthy();
  });
});

const NODE = /^(Song t\d|Up u\d)$/;

interface Json {
  props: { testID?: unknown };
  children: (Json | string)[] | null;
}

function drawnOrder(): string[] {
  const out: string[] = [];
  const walk = (node: Json | string, inside: boolean): void => {
    if (typeof node === "string") {
      if (inside && NODE.test(node)) out.push(node);
      return;
    }
    const within = inside || node.props.testID === "player-sheet-upnext";
    if (node.props.testID === "player-sheet-upnext-divider") out.push("divider");
    node.children?.forEach((child) => {
      walk(child, within);
    });
  };
  const tree: Json | Json[] | null = screen.toJSON();
  [tree ?? []].flat().forEach((root) => {
    walk(root, false);
  });
  return out;
}

const autoplayOff = () => memoryStorage({ [AUTOPLAY_KEY]: "off" });
const flushAll = () => act(() => Promise.resolve());

describe("the tabs", () => {
  it.each([
    ["#336699", mixWithWhite("#336699", color.mix.tabIndicator)],
    [null, color.accent.primary],
  ] as const)("draws the Android indicator for the cover color %s", async (cover, expected) => {
    Platform.OS = "android";
    const ctx = await setup();
    await act(async () => {
      await ctx.playback.playList([{ ...track("t1"), image: tiers("t1", cover) }], 0, album);
    });
    await openSheet();
    const tabs = screen.getAllByRole("tab");
    for (const [i, tab] of tabs.entries()) {
      await fireEvent(tab, "layout", {
        nativeEvent: { layout: { x: i * 120, y: 0, width: 120, height: 48 } },
      });
    }
    for (const key of ["upNext", "lyrics", "related"]) {
      await fireEvent(screen.getByTestId(`player-sheet-tabs-label-${key}`), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 60, height: 20 } },
      });
    }
    const indicator = flatStyle(
      screen.getByTestId("player-sheet-tabs-indicator").props.style as StyleProp<ViewStyle>,
    );
    expect(indicator.backgroundColor).toBe(expected);
  });

  it("draws the tabs across the full width and switches the panel on Android", async () => {
    Platform.OS = "android";
    const ctx = await setup();
    await openSheet();
    const row = flatStyle(
      screen.getByTestId("player-sheet-tabs-row").props.style as StyleProp<ViewStyle>,
    );
    expect(row.paddingHorizontal).toBe(0);
    const tabs = flatStyle(
      screen.getByTestId("player-sheet-tabs").props.style as StyleProp<ViewStyle>,
    );
    expect(tabs).not.toHaveProperty("borderBottomWidth");
    expect(tabs).not.toHaveProperty("borderBottomColor");
    expect(row).not.toHaveProperty("borderBottomWidth");
    expect(row).not.toHaveProperty("borderBottomColor");
    await selectTab(en.player.sheet.tabs.lyrics);
    expect(ctx.getLyrics).toHaveBeenCalledWith("t1");
    expect(
      screen.getByRole("tab", { name: en.player.sheet.tabs.lyrics }).props.accessibilityState,
    ).toEqual({ selected: true });
  });

  it("keeps the pill with the gutter on iOS", async () => {
    await setup();
    await openSheet();
    const row = flatStyle(
      screen.getByTestId("player-sheet-tabs-row").props.style as StyleProp<ViewStyle>,
    );
    expect(row.paddingHorizontal).toBe(layout.gutter);
    const pill = flatStyle(
      screen.getByTestId("player-sheet-tabs").props.style as StyleProp<ViewStyle>,
    );
    expect(pill.backgroundColor).toBe(color.overlay.subtle);
  });
});

describe("up next", () => {
  it("draws the rest of the queue, a divider, then the suggestions with autoplay on", async () => {
    await setup();
    await openSheet();
    await screen.findByText("Up u2");
    expect(drawnOrder()).toEqual(["Song t2", "Song t3", "divider", "Up u2", "Up u3"]);
    expect(flatStyle(screen.getByTestId("player-sheet-upnext-divider").props.style)).toMatchObject({
      borderBottomWidth: border.hairline,
      borderBottomColor: color.surface.border,
    });
    expect(
      flatStyle(screen.getByTestId("player-sheet-upnext-divider").props.style),
    ).not.toHaveProperty("marginVertical");
  });

  it("draws no divider when nothing is left in the queue", async () => {
    await setup({}, ["t1"]);
    await openSheet();
    await screen.findByText("Up u2");
    expect(screen.queryByTestId("player-sheet-upnext-divider")).toBeNull();
  });

  it("draws no divider when nothing is suggested", async () => {
    const only: UpNext = { tracks: upNextFixture.tracks.slice(0, 1) };
    const ctx = await setup({ getUpNext: () => Promise.resolve(ok(only)) });
    await openSheet();
    await screen.findByText("Song t2");
    await waitFor(() => {
      expect(ctx.getUpNext).toHaveBeenCalled();
    });
    await flushAll();
    expect(screen.queryByTestId("player-sheet-upnext-divider")).toBeNull();
    expect(screen.getByText("Song t3")).toBeTruthy();
  });

  it("draws only the rest of the queue with autoplay off", async () => {
    const ctx = await setup({ storage: autoplayOff() });
    await openSheet();
    const toggle = await screen.findByLabelText(en.player.sheet.autoplay);
    expect(toggle.props.value).toBe(false);
    await waitFor(() => {
      expect(ctx.getUpNext).toHaveBeenCalled();
    });
    await flushAll();
    expect(drawnOrder()).toEqual(["Song t2", "Song t3"]);
    await fireEvent(toggle, "valueChange", true);
    await flushAll();
    await screen.findByText("Up u2");
    expect(drawnOrder()).toEqual(["Song t2", "Song t3", "divider", "Up u2", "Up u3"]);
  });

  it("draws neither the suggestions' loading nor their error with autoplay off", async () => {
    await setup({ storage: autoplayOff(), getUpNext: pending });
    await openSheet();
    await screen.findByLabelText(en.player.sheet.autoplay);
    await flushAll();
    expect(screen.queryByLabelText(en.common.loading)).toBeNull();
  });

  it("draws no error with autoplay off when the suggestions fail", async () => {
    const ctx = await setup({
      storage: autoplayOff(),
      getUpNext: () => Promise.resolve(failed),
    });
    await openSheet();
    await screen.findByLabelText(en.player.sheet.autoplay);
    await waitFor(() => {
      expect(ctx.getUpNext).toHaveBeenCalled();
    });
    await flushAll();
    expect(screen.queryByText(en.common.error.generic)).toBeNull();
    expect(screen.getByText("Song t2")).toBeTruthy();
  });

  it("draws the expected empty state with autoplay off when nothing is left", async () => {
    await setup({ storage: autoplayOff() }, ["t1"]);
    await openSheet();
    expect(await screen.findByText(en.player.sheet.upNextEmpty)).toBeTruthy();
    expect(screen.queryByText("Up u2")).toBeNull();
  });

  it("draws the rest of the queue, then the suggestions without the current track", async () => {
    await setup();
    await openSheet();
    await screen.findByText("Up u2");
    const titles = screen
      .getAllByText(/^(Song t[23]|Up u)/)
      .map((node) => String(node.props.children));
    expect(titles).toEqual(["Song t2", "Song t3", "Up u2", "Up u3"]);
    expect(screen.queryByText("Up t1")).toBeNull();
  });

  it("jumps inside the queue when a row of the rest is pressed", async () => {
    const ctx = await setup();
    await openSheet();
    await screen.findByText("Up u2");
    await fireEvent.press(screen.getByRole("button", { name: "Song t3" }));
    expect(ctx.resolve).toHaveBeenLastCalledWith("t3");
    const state = ctx.playback.getState();
    expect(state.index).toBe(2);
    expect(state.queue.map((t) => t.trackId)).toEqual(["t1", "t2", "t3"]);
    expect(state.source).toEqual(album);
  });

  it("plays the suggestions from the pressed one under a track source", async () => {
    const ctx = await setup();
    await openSheet();
    await screen.findByText("Up u3");
    await fireEvent.press(screen.getByRole("button", { name: "Up u3" }));
    const state = ctx.playback.getState();
    expect(state.queue.map((t) => t.trackId)).toEqual(["u2", "u3"]);
    expect(state.current?.trackId).toBe("u3");
    expect(state.source).toEqual({ kind: "track", id: "t1", name: "Song t1" });
  });

  it("dims, disables and announces a track skipped as unavailable on this device, without menu", async () => {
    const ctx = await setup();
    await openSheet();
    await screen.findByText("Up u2");
    const menus = screen.getAllByRole("button", { name: en.trackMenu.more }).length;
    await act(() => {
      ctx.unavailableTracks.mark("t3");
      ctx.unavailableTracks.mark("u2");
    });
    for (const title of ["Song t3", "Up u2"]) {
      expect(screen.getByText(title)).toHaveStyle({ color: color.text.disabled });
      expect(screen.queryByRole("button", { name: title })).toBeNull();
      expect(
        screen.getByLabelText(en.player.sheet.trackUnavailable.replace("{{title}}", title)),
      ).toBeTruthy();
    }
    expect(screen.getAllByRole("button", { name: en.trackMenu.more })).toHaveLength(menus - 2);
  });

  it("plays the suggestions without a skipped one when another suggestion is pressed", async () => {
    const ctx = await setup();
    await openSheet();
    await screen.findByText("Up u3");
    await act(() => {
      ctx.unavailableTracks.mark("u2");
    });
    await fireEvent.press(screen.getByRole("button", { name: "Up u3" }));
    const state = ctx.playback.getState();
    expect(state.queue.map((t) => t.trackId)).toEqual(["u3"]);
    expect(state.current?.trackId).toBe("u3");
  });

  it("plays the suggestions under the source's first track after the source advanced", async () => {
    const ctx = await setup();
    await act(async () => {
      ctx.player.emit({ type: "ended" });
      await Promise.resolve();
    });
    expect(ctx.playback.getState().current?.trackId).toBe("t2");
    await openSheet();
    await screen.findByText("Up u3");
    expect(ctx.getUpNext).toHaveBeenCalledTimes(1);
    expect(ctx.getUpNext).toHaveBeenCalledWith("t1", album);
    await fireEvent.press(screen.getByRole("button", { name: "Up u3" }));
    const state = ctx.playback.getState();
    expect(state.current?.trackId).toBe("u3");
    expect(state.source).toEqual({ kind: "track", id: "t1", name: "Song t1" });
    // the new source asks for its own seed, "u3"; the old seed is not asked again
    expect(ctx.getUpNext.mock.calls.filter((call) => call[0] === "t1")).toHaveLength(1);
  });

  it("marks a later repeat of the current track", async () => {
    const ctx = await setup({}, ["t1", "t2", "t1"]);
    await openSheet();
    await screen.findByText("Up u2");
    await progress(ctx, 1);
    expect(
      within(screen.getByRole("button", { name: "Song t1" })).getByTestId("now-playing-bars"),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("button", { name: "Song t2" })).queryByTestId("now-playing-bars"),
    ).toBeNull();
  });

  it("draws the loading state while pending, keeping the rest of the queue", async () => {
    await setup({ getUpNext: pending });
    await openSheet();
    expect(await screen.findByLabelText(en.common.loading)).toBeTruthy();
    expect(screen.getByText("Song t2")).toBeTruthy();
  });

  it("draws the error with retry, keeping the rest, and retry asks again", async () => {
    const ctx = await setup({ getUpNext: () => Promise.resolve(failed) });
    await openSheet();
    expect(await screen.findByText(en.common.error.offline.title)).toBeTruthy();
    expect(screen.getByText("Song t2")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: en.common.retry }));
    expect(ctx.getUpNext).toHaveBeenCalledTimes(2);
  });

  it("draws the expected empty state when nothing is left and nothing is suggested", async () => {
    const only: UpNext = { tracks: upNextFixture.tracks.slice(0, 1) };
    await setup({ getUpNext: () => Promise.resolve(ok(only)) }, ["t1"]);
    await openSheet();
    expect(await screen.findByText(en.player.sheet.upNextEmpty)).toBeTruthy();
  });
});

describe("lyrics", () => {
  it("loads only once the tab is selected", async () => {
    const ctx = await setup();
    await openSheet();
    expect(ctx.getLyrics).not.toHaveBeenCalled();
    await selectTab(en.player.sheet.tabs.lyrics);
    expect(ctx.getLyrics).toHaveBeenCalledWith("t1");
  });

  it("follows the progress with the playing line in the primary tone and centered", async () => {
    const ctx = await setup();
    await openSheet();
    await selectTab(en.player.sheet.tabs.lyrics);
    await screen.findByText("Line one");
    await progress(ctx, 0);
    expect(screen.getByText("Line one")).toHaveStyle({ color: color.text.primary });
    expect(screen.getByText("Line two")).toHaveStyle({ color: color.text.tertiary });
    await progress(ctx, 12);
    expect(screen.getByText("Line one")).toHaveStyle({ color: color.text.tertiary });
    expect(screen.getByText("Line two")).toHaveStyle({ color: color.text.primary });
    expect(scrollToIndex).toHaveBeenLastCalledWith(
      expect.objectContaining({ index: 1, viewPosition: 0.5 }),
    );
  });

  it("seeks to the start of a pressed line", async () => {
    const ctx = await setup();
    await openSheet();
    await selectTab(en.player.sheet.tabs.lyrics);
    await screen.findByText("Line three");
    await progress(ctx, 1);
    await fireEvent.press(screen.getByRole("button", { name: "Line three" }));
    expect(ctx.player.port.seek).toHaveBeenCalledWith(20);
  });

  it("draws plain lyrics as text that cannot be pressed", async () => {
    const plain: TrackLyrics = {
      lyrics: {
        has_timestamps: false,
        source: null,
        lines: [
          { text: "Plain one", start_ms: null, end_ms: null },
          { text: "Plain two", start_ms: null, end_ms: null },
        ],
      },
    };
    await setup({ getLyrics: () => Promise.resolve(ok(plain)) });
    await openSheet();
    await selectTab(en.player.sheet.tabs.lyrics);
    expect(await screen.findByText("Plain one")).toBeTruthy();
    expect(screen.getByText("Plain two")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Plain one" })).toBeNull();
  });

  it("draws the expected empty state for null lyrics", async () => {
    await setup({ getLyrics: () => Promise.resolve(ok({ lyrics: null })) });
    await openSheet();
    await selectTab(en.player.sheet.tabs.lyrics);
    expect(await screen.findByText(en.player.sheet.lyricsEmpty)).toBeTruthy();
  });

  it("draws the loading state", async () => {
    await setup({ getLyrics: pending });
    await openSheet();
    await selectTab(en.player.sheet.tabs.lyrics);
    expect(screen.getByLabelText(en.common.loading)).toBeTruthy();
  });

  it("draws the error with retry and retry asks again", async () => {
    const ctx = await setup({ getLyrics: () => Promise.resolve(failed) });
    await openSheet();
    await selectTab(en.player.sheet.tabs.lyrics);
    expect(await screen.findByText(en.common.error.offline.title)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: en.common.retry }));
    expect(ctx.getLyrics).toHaveBeenCalledTimes(2);
  });
});

describe("related", () => {
  it("draws the songs, the artists and the albums", async () => {
    const ctx = await setup();
    await openSheet();
    await selectTab(en.player.sheet.tabs.related);
    expect(await screen.findByText("Up r1")).toBeTruthy();
    expect(ctx.getRelated).toHaveBeenCalledWith("t1");
    expect(screen.getByText(en.player.sheet.songs)).toBeTruthy();
    expect(screen.getByText(en.player.sheet.artists)).toBeTruthy();
    expect(screen.getByText("Similar Artist")).toBeTruthy();
    expect(screen.getByText(en.player.sheet.albums)).toBeTruthy();
    expect(screen.getByText("Related Album")).toBeTruthy();
  });

  it("hides an empty section", async () => {
    const partial: TrackRelated = { ...relatedFixture, songs: [] };
    await setup({ getRelated: () => Promise.resolve(ok(partial)) });
    await openSheet();
    await selectTab(en.player.sheet.tabs.related);
    expect(await screen.findByText("Similar Artist")).toBeTruthy();
    expect(screen.queryByText(en.player.sheet.songs)).toBeNull();
  });

  it("draws the expected empty state for three empty lists", async () => {
    await setup({ getRelated: () => Promise.resolve(ok({ songs: [], artists: [], albums: [] })) });
    await openSheet();
    await selectTab(en.player.sheet.tabs.related);
    expect(await screen.findByText(en.player.sheet.relatedEmpty)).toBeTruthy();
  });

  it("plays the related songs from the pressed one under a track source", async () => {
    const ctx = await setup();
    await openSheet();
    await selectTab(en.player.sheet.tabs.related);
    await screen.findByText("Up r1");
    await fireEvent.press(screen.getByRole("button", { name: "Up r1" }));
    const state = ctx.playback.getState();
    expect(state.current?.trackId).toBe("r1");
    expect(state.source).toEqual({ kind: "track", id: "t1", name: "Song t1" });
  });

  it("draws the related songs as a row section with flush rows and the up next list with no separator", async () => {
    await setup();
    await openSheet();
    await screen.findByText("Up u2");
    expectNoRowSeparator(screen.getByTestId("player-sheet-upnext"));
    await selectTab(en.player.sheet.tabs.related);
    await screen.findByText("Up r1");
    const section = screen.getByTestId("player-sheet-related-songs");
    expect(within(section).getByText(en.player.sheet.songs)).toBeTruthy();
    expectFlushRows(screen.getByTestId("player-sheet-related-songs-rows"));
  });

  it("marks the current track among the related songs", async () => {
    const withCurrent: TrackRelated = {
      ...relatedFixture,
      songs: [...relatedFixture.songs, ...upNextFixture.tracks.slice(0, 1)],
    };
    const ctx = await setup({ getRelated: () => Promise.resolve(ok(withCurrent)) });
    await openSheet();
    await selectTab(en.player.sheet.tabs.related);
    await screen.findByText("Up r1");
    await progress(ctx, 1);
    expect(
      within(screen.getByRole("button", { name: "Up t1" })).getByTestId("now-playing-bars"),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("button", { name: "Up r1" })).queryByTestId("now-playing-bars"),
    ).toBeNull();
  });

  it("closes the player and opens the album in the current tab", async () => {
    await setup();
    await openSheet();
    await selectTab(en.player.sheet.tabs.related);
    await screen.findByText("Related Album");
    await fireEvent.press(screen.getByRole("button", { name: "Related Album" }));
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/album/[id]", params: { id: "MPREb_2" } });
  });

  it("closes the player and opens the artist in the current tab", async () => {
    await setup();
    await openSheet();
    await selectTab(en.player.sheet.tabs.related);
    await screen.findByText("Similar Artist");
    await fireEvent.press(screen.getByRole("button", { name: "Similar Artist" }));
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/artist/[id]", params: { id: "UCar2" } });
  });

  it("draws the loading state", async () => {
    await setup({ getRelated: pending });
    await openSheet();
    await selectTab(en.player.sheet.tabs.related);
    expect(screen.getByLabelText(en.common.loading)).toBeTruthy();
  });

  it("draws the error with retry and retry asks again", async () => {
    const ctx = await setup({ getRelated: () => Promise.resolve(failed) });
    await openSheet();
    await selectTab(en.player.sheet.tabs.related);
    expect(await screen.findByText(en.common.error.offline.title)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: en.common.retry }));
    expect(ctx.getRelated).toHaveBeenCalledTimes(2);
  });
});

describe("the track menu in the sheet rows", () => {
  const more = () => screen.getAllByRole("button", { name: en.trackMenu.more });

  it("draws a more button on each up next row", async () => {
    await setup();
    await openSheet();
    await screen.findByText("Up u2");
    // The two queued songs and the two suggestions; the header's is hidden behind the open sheet.
    expect(more()).toHaveLength(4);
  });

  it("draws a more button on each related song", async () => {
    await setup();
    await openSheet();
    await selectTab(en.player.sheet.tabs.related);
    await screen.findByText("Up r1");
    expect(more()).toHaveLength(1);
  });
});

describe("the handle nudge", () => {
  const open = (ctx: ReturnType<typeof makeCore>) =>
    render(
      <Wrapper core={ctx.core}>
        <Insets>
          <PlayerScreen />
        </Insets>
      </Wrapper>,
    );
  const play = (ctx: ReturnType<typeof makeCore>, ids = ["t1", "t2"]) =>
    act(async () => {
      await ctx.playback.playList(ids.map(track), 0, album);
    });

  it("bounces the handle on the first opening on a track and not on the second", async () => {
    const ctx = makeCore();
    const first = await open(ctx);
    await play(ctx);
    expect(bounced()).toBe(true);
    await first.unmount();
    timing.mockClear();
    await open(ctx);
    await flushAll();
    expect(bounced()).toBe(false);
  });

  it("bounces it on an opening on another track", async () => {
    const ctx = makeCore();
    const first = await open(ctx);
    await play(ctx);
    await first.unmount();
    await act(() => ctx.playback.next());
    timing.mockClear();
    await open(ctx);
    await flushAll();
    expect(bounced()).toBe(true);
  });

  it("does not bounce it when the track changes while the player is open", async () => {
    const ctx = makeCore();
    await open(ctx);
    await play(ctx);
    timing.mockClear();
    await act(() => ctx.playback.next());
    expect(bounced()).toBe(false);
  });

  it("does not bounce it under reduce motion", async () => {
    const reduce = jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    const ctx = makeCore();
    await open(ctx);
    await flushAll();
    await play(ctx);
    expect(bounced()).toBe(false);
    reduce.mockRestore();
  });
});
