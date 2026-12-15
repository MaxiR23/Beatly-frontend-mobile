// apps/mobile/test/screens/aiChat/AiChatScreen.test.tsx
//
// Tests for the AI chat screen.
//
// Tested:
// - AiChatScreen
//
// What is covered:
// - the header: the AI's mark (AiMark) beside the title, the close arrow calling onRequestClose and "Early Beta"; the Android back doing the same
// - with a track loaded: "Now playing" with its line, the bars in the AI's accent, the song heading and subheading and the four labelled suggestions in order, the song placeholder; with none: no card and the general set and placeholder
// - opened about a song from the track menu: "About this song", that song as context and its suggestions, the menu subheading, the bars only while it is the loaded one
// - a suggestion sending its translated label, the user's bubble, the typing indicator with its label while an answer is on its way, the answer bubble, the message field sending and clearing
// - the track context and the history passed to the chat service
// - AI text drawn as plain text: markup and a link in a reply are shown as written and nothing in the bubble is a link
// - a refusal, an invalid reply with its retry, an unanswered one with its retry (the same message sent again), a rejected key
// - a playlist request: the card with its cover, title, "Beatly · 10 songs", Play and Save; Play plays the found songs as one source (the ai one) and does not restart it while it plays, resuming it when paused; the card opens the unsaved playlist from its intro or its summary (not from Play or Save, nor the disabled Saved), the saved one after saving and nothing while the save is pending, and none of that asks the feedback sheet; the card's cover animates on creation and marks the card seen in the store; Save creates the playlist once and reads Saved, disabled; a failed save shows the generic error and Save again; none found draws its line and no card; rate limited draws its line and no retry; a failed resolve draws could not answer and its retry resolves again without asking the AI
// - the session feedback: closing after at least one AI answer asks the sheet first, once a local day (a second close the same day, with the same storage, closes at once), with no answer it closes at once; Send disabled until a mood is chosen; the comment stops at 500; Not now closes without sending; Send posts the mood, comment, AI, model, request and the last playlist's amounts, draws Thanks and then closes; a failed send still draws Thanks and no error
// - the playlist vote stored with its message: a card read back with a stored vote draws the thanks without the thumbs and sends nothing; voting stores it and sends it once, and the reopened card draws the thanks with no second send, also when the send failed
// - the field's limit of 500 characters and the line under it
//
// Run with: pnpm --filter @beatly/mobile test -- AiChatScreen
//
// SEE: apps/mobile/src/screens/aiChat/AiChatScreen.tsx

import type {
  AiAskOutcome,
  AiHistoryService,
  AiService,
  HttpOutcome,
  PlayableTrack,
  PlaylistsService,
  ResolveTracksResult,
  StoragePort,
} from "@beatly/core";
import { color, layout, motion } from "@beatly/ui";
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AccessibilityInfo, BackHandler } from "react-native";

import { i18n } from "../../../src/adapters/i18n.ts";
import { resources } from "../../../src/i18n/resources.ts";
import { usePlaylists } from "../../../src/queries/usePlaylists.ts";
import { AiChatScreen } from "../../../src/screens/aiChat/AiChatScreen.tsx";
import { flatStyle } from "../../helpers/flatStyle.ts";
import { makeCore, memoryStorage, Wrapper } from "../../helpers/core.tsx";
import { Insets } from "../../helpers/insets.tsx";
import {
  answerOf,
  playlistOutcome,
  playlistReply as playlistReplyOf,
  refusalOutcome,
  resolved,
  songs,
  track,
} from "./aiChatHelpers.tsx";

const en = resources.en.aiChat;

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

afterEach(() => {
  jest.restoreAllMocks();
});

function PlaylistsProbe() {
  usePlaylists();
  return null;
}

async function setup(
  options: {
    outcomes?: readonly AiAskOutcome[];
    resolves?: readonly HttpOutcome<ResolveTracksResult>[];
    createAiPlaylist?: PlaylistsService["createAiPlaylist"];
    sendFeedback?: AiService["sendFeedback"];
    storage?: StoragePort;
    withTrack?: boolean;
    hold?: boolean;
    // Keeps the playlists list active, so a save's invalidations wait for its refetch.
    listPlaylists?: PlaylistsService["listPlaylists"];
    // The song the chat was opened about from the track menu.
    fixed?: PlayableTrack;
    // Overrides of the AI history (a read that is pending or fails).
    aiHistory?: Partial<AiHistoryService>;
    // Runs before the screen renders: stored conversations and playlists of an earlier opening.
    seed?: (ctx: ReturnType<typeof makeCore>) => Promise<void>;
  } = {},
) {
  const queue = [...(options.outcomes ?? [])];
  const resolves = [...(options.resolves ?? [])];
  const release: { current: (outcome: AiAskOutcome) => void } = { current: () => undefined };
  const ctx = makeCore({
    resolveTracks: () =>
      Promise.resolve(
        resolves.shift() ?? ({ kind: "transport_failure", cause: "network" } as const),
      ),
    ...(options.createAiPlaylist !== undefined
      ? { createAiPlaylist: options.createAiPlaylist }
      : {}),
    ...(options.listPlaylists !== undefined ? { listPlaylists: options.listPlaylists } : {}),
    ...(options.sendFeedback !== undefined ? { sendFeedback: options.sendFeedback } : {}),
    ...(options.storage !== undefined ? { storage: options.storage } : {}),
    ...(options.aiHistory !== undefined ? { aiHistory: options.aiHistory } : {}),
    aiAsk: () =>
      options.hold === true
        ? new Promise<AiAskOutcome>((resolve) => {
            release.current = resolve;
          })
        : Promise.resolve(queue.shift() ?? ({ kind: "failed", cause: "network" } as const)),
  });
  if (options.withTrack === true) {
    await act(async () => {
      await ctx.playback.playList([track], 0, { kind: "album", id: "a1", name: "Blue Album" });
    });
  }
  await options.seed?.(ctx);
  const onRequestClose = jest.fn();
  const onOpenPlaylist = jest.fn();
  await render(
    <Wrapper core={ctx.core}>
      {options.listPlaylists !== undefined ? <PlaylistsProbe /> : null}
      <Insets>
        <AiChatScreen
          track={options.fixed ?? null}
          onRequestClose={onRequestClose}
          onOpenPlaylist={onOpenPlaylist}
        />
      </Insets>
    </Wrapper>,
  );
  return { ...ctx, onRequestClose, onOpenPlaylist, release };
}

const field = () => screen.getByLabelText(en.fieldLabel);
const sendButton = () => screen.getByRole("button", { name: en.send });
const ask = async (text: string) => {
  await fireEvent.changeText(field(), text);
  await fireEvent.press(sendButton());
};

describe("the AI chat screen header", () => {
  it("draws the title and closes with the arrow", async () => {
    const { onRequestClose } = await setup();
    expect(screen.getByText(en.title)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: en.close }));
    expect(onRequestClose).toHaveBeenCalledTimes(1);
  });

  it("draws the AI's mark beside the title", async () => {
    await setup();
    const mark = screen.getByTestId("ai-mark", { includeHiddenElements: true });
    expect(flatStyle(mark.props.style)).toMatchObject({
      width: layout.aiMark,
      height: layout.aiMark,
    });
  });

  it("closes with the Android back button", async () => {
    const add = jest.spyOn(BackHandler, "addEventListener");
    const { onRequestClose } = await setup();
    const press = add.mock.calls[0]?.[1];
    if (press === undefined) throw new Error("no back handler");
    let handled = false;
    await act(() => {
      handled = press({ type: "hardwareBackPress", timeStamp: 0 }) === true;
    });
    // Taken by the chat, so the route under it does not also go back.
    expect(handled).toBe(true);
    expect(onRequestClose).toHaveBeenCalledTimes(1);
  });
});

describe("the empty state", () => {
  it("draws the song set, the now playing card and the song placeholder while a track is loaded", async () => {
    await setup({ withTrack: true });
    const card = screen.getByTestId("ai-chat-now-playing");
    expect(within(card).getByText(en.nowPlaying)).toBeTruthy();
    expect(within(card).getByText("Blue Song · Ann, Bo")).toBeTruthy();
    const bars = within(card).getAllByTestId("now-playing-bar");
    expect(bars).toHaveLength(3);
    for (const bar of bars) {
      expect(flatStyle(bar.props.style).backgroundColor).toBe(color.ai.accent);
    }
    expect(screen.getByText(en.song.heading)).toBeTruthy();
    expect(screen.getByText(en.song.subheading)).toBeTruthy();
    const labels = screen
      .getAllByRole("button")
      .map((button) => button.props.accessibilityLabel as string)
      .filter((label) => label.includes(", "));
    expect(labels).toEqual([
      `${en.tags.song}, ${en.suggestions.lyrics}`,
      `${en.tags.song}, ${en.suggestions.recording}`,
      `${en.tags.playlist}, ${en.suggestions.similar}`,
      `${en.tags.playlist}, ${en.suggestions.workout}`,
    ]);
    expect(field().props.placeholder).toBe(en.placeholder.song);
  });

  it("opened about a song: the card says 'About this song', the song set and the menu subheading, and sends that song as context", async () => {
    const { aiAsk } = await setup({
      fixed: { ...track, title: "Other Song", album: "Other Album" },
    });
    const card = screen.getByTestId("ai-chat-now-playing");
    expect(within(card).getByText(en.aboutThisSong)).toBeTruthy();
    expect(within(card).queryByText(en.nowPlaying)).toBeNull();
    expect(within(card).getByText("Other Song · Ann, Bo")).toBeTruthy();
    // Nothing is loaded in the player, so the card has no bars.
    expect(within(card).queryAllByTestId("now-playing-bar")).toHaveLength(0);
    expect(screen.getByText(en.song.heading)).toBeTruthy();
    expect(screen.getByText(en.song.subheadingMenu)).toBeTruthy();
    expect(screen.queryByText(en.song.subheading)).toBeNull();
    expect(field().props.placeholder).toBe(en.placeholder.song);
    await fireEvent.press(
      screen.getByRole("button", { name: `${en.tags.song}, ${en.suggestions.lyrics}` }),
    );
    expect(aiAsk.mock.calls[0]?.[0]).toMatchObject({
      context: { title: "Other Song", artist: "Ann, Bo", album: "Other Album" },
    });
  });

  it("opened about the song that is loaded: the card keeps its bars", async () => {
    await setup({ withTrack: true, fixed: track });
    const card = screen.getByTestId("ai-chat-now-playing");
    expect(within(card).getByText(en.aboutThisSong)).toBeTruthy();
    expect(within(card).getAllByTestId("now-playing-bar")).toHaveLength(3);
  });

  it("draws the general set and no card while nothing is loaded", async () => {
    await setup();
    expect(screen.queryByTestId("ai-chat-now-playing")).toBeNull();
    expect(screen.getByText(en.general.heading)).toBeTruthy();
    expect(screen.getByText(en.general.subheading)).toBeTruthy();
    const labels = screen
      .getAllByRole("button")
      .map((button) => button.props.accessibilityLabel as string)
      .filter((label) => label.includes(", "));
    expect(labels).toEqual([
      `${en.tags.playlist}, ${en.suggestions.workout}`,
      `${en.tags.playlist}, ${en.suggestions.study}`,
      `${en.tags.playlist}, ${en.suggestions.preparty}`,
      `${en.tags.music}, ${en.suggestions.trap}`,
    ]);
    expect(field().props.placeholder).toBe(en.placeholder.general);
    expect(screen.getByText(en.musicOnly)).toBeTruthy();
  });

  it("limits the message to 500 characters", async () => {
    await setup();
    expect(field().props.maxLength).toBe(500);
  });
});

describe("a conversation", () => {
  it("sends the label of a suggestion and draws the user's bubble, the typing indicator and then the answer", async () => {
    const { aiAsk, release } = await setup({ hold: true, withTrack: true });
    await fireEvent.press(
      screen.getByRole("button", {
        name: `${en.tags.song}, ${en.suggestions.lyrics}`,
      }),
    );
    expect(aiAsk).toHaveBeenCalledTimes(1);
    expect(aiAsk.mock.calls[0]?.[0]).toEqual({
      history: [],
      message: en.suggestions.lyrics,
      context: { title: "Blue Song", artist: "Ann, Bo", album: "Blue Album" },
    });
    expect(screen.getByText(en.suggestions.lyrics)).toBeTruthy();
    expect(screen.queryByText(en.song.heading)).toBeNull();
    expect(screen.getByLabelText(en.typing)).toBeTruthy();
    await act(() => {
      release.current(answerOf("It is about the sea."));
    });
    await waitFor(() => {
      expect(screen.queryByLabelText(en.typing)).toBeNull();
    });
    expect(screen.getByText("It is about the sea.")).toBeTruthy();
  });

  it("sends the typed text, clears the field and passes the earlier exchanges as history", async () => {
    const { aiAsk } = await setup({ outcomes: [answerOf("first"), answerOf("second")] });
    await ask("  hello there  ");
    await waitFor(() => {
      expect(screen.getByText("first")).toBeTruthy();
    });
    expect(field().props.value).toBe("");
    await ask("and more");
    await waitFor(() => {
      expect(screen.getByText("second")).toBeTruthy();
    });
    expect(aiAsk.mock.calls[1]?.[0]).toEqual({
      history: [
        { role: "user", text: "hello there" },
        { role: "assistant", reply: { type: "answer", text: "first" } },
      ],
      message: "and more",
      context: null,
    });
  });

  it("does not send an empty message", async () => {
    const { aiAsk } = await setup();
    await fireEvent.changeText(field(), "   ");
    await fireEvent.press(sendButton());
    expect(aiAsk).not.toHaveBeenCalled();
  });

  it("draws the AI's text as plain text, with no link and no markup", async () => {
    const text = "<b>bold</b> see https://example.invalid/x and [a](https://example.invalid)";
    await setup({ outcomes: [answerOf(text)] });
    await ask("tell me");
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    const props = screen.getByText(text).props as Record<string, unknown>;
    expect(props.dataDetectorType).toBeUndefined();
    expect(props.selectable).toBeUndefined();
  });

  it("draws a refusal as its own message", async () => {
    await setup({ outcomes: [refusalOutcome] });
    await ask("capital of France?");
    expect(await screen.findByText(en.refusal)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("draws a rejected key and points to Settings in its text, with no retry", async () => {
    await setup({ outcomes: [{ kind: "key_rejected" }] });
    await ask("hello");
    expect(await screen.findByText(en.keyRejected)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("draws an invalid reply with a retry that sends the same message again", async () => {
    const { aiAsk } = await setup({ outcomes: [{ kind: "invalid" }, answerOf("fine now")] });
    await ask("Make me a playlist");
    expect(await screen.findByText(en.invalid)).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: resources.en.common.retry }));
    expect(await screen.findByText("fine now")).toBeTruthy();
    expect(aiAsk).toHaveBeenCalledTimes(2);
    expect(aiAsk.mock.calls[1]?.[0].message).toBe("Make me a playlist");
    expect(screen.queryByText(en.invalid)).toBeNull();
    expect(screen.getAllByText("Make me a playlist")).toHaveLength(1);
  });

  it("draws an unanswered request with a retry, and never the failure's own words", async () => {
    await setup({ outcomes: [{ kind: "failed", cause: "timeout" }] });
    await ask("hello");
    expect(await screen.findByText(en.unanswered)).toBeTruthy();
    expect(screen.getByRole("link", { name: resources.en.common.retry })).toBeTruthy();
    expect(screen.queryByText(/timeout/)).toBeNull();
  });

  it("a playlist request draws the card with the cover, the title, the count found, Play and Save", async () => {
    const ctx = await setup({
      outcomes: [playlistOutcome("Night drive")],
      resolves: [resolved(songs(10), 0)],
    });
    await ask("Make me a playlist");
    expect(await screen.findByTestId("ai-playlist-card")).toBeTruthy();
    expect(screen.getByText(en.playlist.intro)).toBeTruthy();
    // The cover and the card's summary button are both labelled by the title.
    expect(screen.getAllByLabelText("Night drive")).toHaveLength(2);
    expect(screen.getByText("Beatly · 10 songs")).toBeTruthy();
    expect(screen.getByRole("button", { name: en.playlist.play })).toBeTruthy();
    expect(screen.getByRole("button", { name: en.playlist.save })).toBeTruthy();
    expect(ctx.resolveTracks).toHaveBeenCalledTimes(1);
    expect(ctx.resolveTracks.mock.calls[0]?.[0]).toHaveLength(10);
    expect(ctx.createAiPlaylist).not.toHaveBeenCalled();
  });

  it("counts the songs found, not the ones the AI asked for", async () => {
    await setup({ outcomes: [playlistOutcome("Night drive")], resolves: [resolved(songs(7), 3)] });
    await ask("Make me a playlist");
    expect(await screen.findByText("Beatly · 7 songs")).toBeTruthy();
  });

  it("Play plays the found tracks under the ai source", async () => {
    const ctx = await setup({
      outcomes: [playlistOutcome("Night drive")],
      resolves: [resolved(songs(10))],
    });
    await ask("Make me a playlist");
    await fireEvent.press(await screen.findByRole("button", { name: en.playlist.play }));
    await waitFor(() => {
      expect(ctx.playback.getState().source).toMatchObject({ kind: "ai", name: "Night drive" });
    });
    expect(ctx.playback.getState().source?.id).toMatch(/^ai-\d+-\d+$/);
    expect(ctx.playback.getState().queue.map((t) => t.trackId)).toEqual(
      songs(10).map((s) => s.track_id),
    );
  });

  it("Save creates the playlist once with the cover and found songs and shows Saved, disabled", async () => {
    const created = {
      id: "p-new",
      owner_id: "u1",
      title: "Night drive",
      description: null,
      is_public: false,
      created_at: "2026-12-14T00:00:00Z",
      updated_at: "2026-12-14T00:00:00Z",
      source: "ai",
      cover: { family: "noche", hue: 0 },
    } as const;
    const ctx = await setup({
      outcomes: [playlistOutcome("Night drive")],
      resolves: [resolved(songs(10))],
      createAiPlaylist: () => Promise.resolve({ kind: "success", data: created, maxAgeSeconds: 0 }),
    });
    await ask("Make me a playlist");
    await fireEvent.press(await screen.findByRole("button", { name: en.playlist.save }));
    const saved = await screen.findByRole("button", { name: en.playlist.saved });
    expect(saved).toBeDisabled();
    expect(ctx.createAiPlaylist).toHaveBeenCalledTimes(1);
    expect(ctx.createAiPlaylist.mock.calls[0]?.[0]).toEqual({
      title: "Night drive",
      cover: { family: "noche", hue: 0 },
      songs: songs(10),
    });
  });

  it("a failed save shows the generic error and Save again", async () => {
    await setup({
      outcomes: [playlistOutcome("Night drive")],
      resolves: [resolved(songs(10))],
      createAiPlaylist: () => Promise.resolve({ kind: "transport_failure", cause: "network" }),
    });
    await ask("Make me a playlist");
    await fireEvent.press(await screen.findByRole("button", { name: en.playlist.save }));
    expect(await screen.findByText(resources.en.common.error.generic)).toBeTruthy();
    expect(screen.getByRole("button", { name: en.playlist.save })).toBeEnabled();
  });

  const created = {
    id: "p-new",
    owner_id: "u1",
    title: "Night drive",
    description: null,
    is_public: false,
    created_at: "2026-12-14T00:00:00Z",
    updated_at: "2026-12-14T00:00:00Z",
    source: "ai",
    cover: { family: "noche", hue: 0 },
  } as const;

  async function withCard(options: Parameters<typeof setup>[0] = {}) {
    const ctx = await setup({
      outcomes: [playlistOutcome("Night drive")],
      resolves: [resolved(songs(3))],
      ...options,
    });
    await ask("Make me a playlist");
    await screen.findByTestId("ai-playlist-card");
    return ctx;
  }

  it("pressing a found card outside its buttons opens the unsaved playlist by its playlistId", async () => {
    const ctx = await withCard();
    await fireEvent.press(screen.getByTestId("ai-playlist-card-open"));
    expect(ctx.onOpenPlaylist).toHaveBeenCalledTimes(1);
    const href = ctx.onOpenPlaylist.mock.calls[0]?.[0] as {
      pathname: string;
      params: { id: string };
    };
    expect(href.pathname).toBe("/playlist-ai/[id]");
    expect(ctx.aiUnsavedPlaylists.get(href.params.id)?.title).toBe("Night drive");
    await fireEvent.press(screen.getByText(en.playlist.intro));
    expect(ctx.onOpenPlaylist).toHaveBeenCalledTimes(2);
  });

  it("opening a card does not ask the feedback sheet and does not close the chat itself", async () => {
    const ctx = await withCard();
    await fireEvent.press(screen.getByTestId("ai-playlist-card-open"));
    expect(screen.queryByText(en.session.title)).toBeNull();
    expect(ctx.onRequestClose).not.toHaveBeenCalled();
  });

  it("Play and Save do not open the card", async () => {
    const ctx = await withCard({
      createAiPlaylist: () => Promise.resolve({ kind: "success", data: created, maxAgeSeconds: 0 }),
    });
    await fireEvent.press(screen.getByRole("button", { name: en.playlist.play }));
    await fireEvent.press(screen.getByRole("button", { name: en.playlist.save }));
    await screen.findByRole("button", { name: en.playlist.saved });
    expect(ctx.onOpenPlaylist).not.toHaveBeenCalled();
  });

  it("after saving, the card opens /playlist/[id] with the saved id", async () => {
    const ctx = await withCard({
      createAiPlaylist: () => Promise.resolve({ kind: "success", data: created, maxAgeSeconds: 0 }),
    });
    await fireEvent.press(screen.getByRole("button", { name: en.playlist.save }));
    await screen.findByRole("button", { name: en.playlist.saved });
    await fireEvent.press(screen.getByTestId("ai-playlist-card-open"));
    expect(ctx.onOpenPlaylist).toHaveBeenCalledWith({
      pathname: "/playlist/[id]",
      params: { id: "p-new" },
    });
  });

  it("the card does not open while its save is pending", async () => {
    const release: { current: () => void } = { current: () => undefined };
    const ctx = await withCard({
      createAiPlaylist: () =>
        new Promise((resolve) => {
          release.current = () => {
            resolve({ kind: "success", data: created, maxAgeSeconds: 0 });
          };
        }),
    });
    await fireEvent.press(screen.getByRole("button", { name: en.playlist.save }));
    await fireEvent.press(screen.getByTestId("ai-playlist-card-open"));
    expect(ctx.onOpenPlaylist).not.toHaveBeenCalled();
    await act(() => {
      release.current();
    });
    await screen.findByRole("button", { name: en.playlist.saved });
  });

  it("Play on the card does not restart a playing playlist and resumes it when paused", async () => {
    const ctx = await withCard();
    await fireEvent.press(screen.getByRole("button", { name: en.playlist.play }));
    await waitFor(() => {
      expect(ctx.playback.getState().source?.kind).toBe("ai");
    });
    const started = ctx.playback.getState();
    const resolveCalls = ctx.resolve.mock.calls.length;
    await fireEvent.press(screen.getByRole("button", { name: en.playlist.play }));
    expect(ctx.playback.getState().sourceStart).toBe(started.sourceStart);
    expect(ctx.resolve.mock.calls.length).toBe(resolveCalls);
    await act(async () => {
      await ctx.playback.toggle();
    });
    expect(ctx.playback.getState().status).toBe("paused");
    await fireEvent.press(screen.getByRole("button", { name: en.playlist.play }));
    await waitFor(() => {
      expect(ctx.playback.getState().status).not.toBe("paused");
    });
    expect(ctx.playback.getState().sourceStart).toBe(started.sourceStart);
    expect(ctx.playback.getState().queue).toBe(started.queue);
  });

  it("Play on the card does not restart the queue while the save's refetches are pending and the source already moved", async () => {
    let listed = 0;
    const ctx = await withCard({
      createAiPlaylist: () => Promise.resolve({ kind: "success", data: created, maxAgeSeconds: 0 }),
      listPlaylists: () => {
        listed += 1;
        return listed === 1
          ? Promise.resolve({
              kind: "success",
              data: { items: [], page: { next_cursor: null, has_more: false } },
              maxAgeSeconds: 0,
            } as never)
          : new Promise(() => undefined);
      },
    });
    await fireEvent.press(screen.getByRole("button", { name: en.playlist.play }));
    await waitFor(() => {
      expect(ctx.playback.getState().source?.kind).toBe("ai");
    });
    await fireEvent.press(screen.getByRole("button", { name: en.playlist.save }));
    await waitFor(() => {
      expect(ctx.playback.getState().source).toEqual({
        kind: "playlist",
        id: "p-new",
        name: "Night drive",
      });
    });
    // The save has not settled (its refetch is pending): the store already holds the saved id, so the card reads Saved, disabled.
    expect(screen.getByRole("button", { name: en.playlist.saved })).toBeDisabled();
    const started = ctx.playback.getState();
    await fireEvent.press(screen.getByRole("button", { name: en.playlist.play }));
    expect(ctx.playback.getState().sourceStart).toBe(started.sourceStart);
    expect(ctx.playback.getState().queue).toBe(started.queue);
  });

  it("the card's cover animates on creation and marks the card seen in the store, not the header", async () => {
    const ctx = await withCard();
    await fireEvent.press(screen.getByTestId("ai-playlist-card-open"));
    const href = ctx.onOpenPlaylist.mock.calls[0]?.[0] as { params: { id: string } };
    await waitFor(() => {
      expect(ctx.aiUnsavedPlaylists.get(href.params.id)?.seen).toEqual({
        card: true,
        header: false,
      });
    });
  });

  it("none found draws its line and no card", async () => {
    await setup({ outcomes: [playlistOutcome("Night drive")], resolves: [resolved([], 10)] });
    await ask("Make me a playlist");
    expect(await screen.findByText(en.playlist.none)).toBeTruthy();
    expect(screen.queryByTestId("ai-playlist-card")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("rate limited draws its line and no retry", async () => {
    await setup({
      outcomes: [playlistOutcome("Night drive")],
      resolves: [{ kind: "api_failure", reason: "rate_limited" }],
    });
    await ask("Make me a playlist");
    expect(await screen.findByText(en.playlist.rateLimited)).toBeTruthy();
    expect(screen.queryByText("rate_limited")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByTestId("ai-playlist-card")).toBeNull();
  });

  it("a failed resolve draws could not answer and its retry resolves again without asking the AI", async () => {
    const ctx = await setup({
      outcomes: [playlistOutcome("Night drive")],
      resolves: [{ kind: "api_failure", reason: "upstream_error" }, resolved(songs(10))],
    });
    await ask("Make me a playlist");
    expect(await screen.findByText(en.unanswered)).toBeTruthy();
    await fireEvent.press(screen.getByRole("link", { name: resources.en.common.retry }));
    expect(await screen.findByTestId("ai-playlist-card")).toBeTruthy();
    expect(ctx.resolveTracks).toHaveBeenCalledTimes(2);
    expect(ctx.aiAsk).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(en.unanswered)).toBeNull();
  });

  it("no longer draws the intro line with the title", async () => {
    await setup({ outcomes: [playlistOutcome("Night drive")], resolves: [resolved(songs(10))] });
    await ask("Make me a playlist");
    await screen.findByTestId("ai-playlist-card");
    expect(screen.queryByText("I made you this playlist: Night drive")).toBeNull();
  });
});

describe("the session feedback sheet", () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  });

  const closeChat = () => fireEvent.press(screen.getByRole("button", { name: en.close }));
  const sheetSend = () => {
    const buttons = screen.getAllByRole("button", { name: en.session.send });
    const last = buttons[buttons.length - 1];
    if (last === undefined) throw new Error("no send button");
    return last;
  };
  const mood = (label: string) => screen.getByRole("radio", { name: label });

  it("closing with no AI answer closes at once and never asks", async () => {
    const { onRequestClose, sendFeedback } = await setup();
    await closeChat();
    expect(onRequestClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(en.session.title)).toBeNull();
    expect(sendFeedback).not.toHaveBeenCalled();
  });

  it("closing after a failed request closes at once: no answer, no sheet", async () => {
    const { onRequestClose } = await setup({ outcomes: [{ kind: "failed", cause: "network" }] });
    await ask("Hello");
    await screen.findByText(en.unanswered);
    await closeChat();
    expect(onRequestClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(en.session.title)).toBeNull();
  });

  it("closing after an answer shows the sheet first and the chat closes only when it is done", async () => {
    const { onRequestClose } = await setup({ outcomes: [answerOf("It is about the sea.")] });
    await ask("What is it about?");
    await screen.findByText("It is about the sea.");
    await closeChat();
    expect(await screen.findByText(en.session.title)).toBeTruthy();
    expect(screen.getByText(en.session.subtitle)).toBeTruthy();
    expect(onRequestClose).not.toHaveBeenCalled();
  });

  it("asks once a day: the next close with the same storage closes at once", async () => {
    const storage = memoryStorage();
    const first = await setup({ outcomes: [answerOf("one")], storage });
    await ask("Hello");
    await screen.findByText("one");
    await closeChat();
    await screen.findByText(en.session.title);
    await fireEvent.press(screen.getByRole("button", { name: en.session.notNow }));
    await waitFor(() => {
      expect(first.onRequestClose).toHaveBeenCalledTimes(1);
    });
    await act(async () => {
      await Promise.resolve();
    });
    // A new session, the same device and day.
    const second = await setup({ outcomes: [answerOf("two")], storage });
    await ask("Hello again");
    await screen.findByText("two");
    await closeChat();
    await waitFor(() => {
      expect(second.onRequestClose).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText(en.session.title)).toBeNull();
  });

  it("Send is disabled until a mood is chosen and the comment stops at 500", async () => {
    await setup({ outcomes: [answerOf("one")] });
    await ask("Hello");
    await screen.findByText("one");
    await closeChat();
    await screen.findByText(en.session.title);
    expect(sheetSend()).toBeDisabled();
    await fireEvent.press(mood(en.session.moods.meh));
    expect(sheetSend()).toBeEnabled();
    expect(mood(en.session.moods.meh).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByLabelText(en.session.comment).props.maxLength).toBe(500);
  });

  it("Not now closes without sending", async () => {
    const { onRequestClose, sendFeedback } = await setup({ outcomes: [answerOf("one")] });
    await ask("Hello");
    await screen.findByText("one");
    await closeChat();
    await screen.findByText(en.session.title);
    await fireEvent.press(screen.getByRole("button", { name: en.session.notNow }));
    await waitFor(() => {
      expect(onRequestClose).toHaveBeenCalledTimes(1);
    });
    expect(sendFeedback).not.toHaveBeenCalled();
  });

  it("Send posts the mood, comment, AI, model, request and the last playlist's amounts, thanks, then closes", async () => {
    jest.useFakeTimers({ advanceTimers: true });
    const { onRequestClose, sendFeedback } = await setup({
      outcomes: [playlistOutcome("Night drive")],
      resolves: [resolved(songs(7), 3)],
    });
    await ask("Make me a playlist");
    await screen.findByTestId("ai-playlist-card");
    await closeChat();
    await screen.findByText(en.session.title);
    await fireEvent.press(mood(en.session.moods.good));
    await fireEvent.changeText(screen.getByLabelText(en.session.comment), "  Loved it  ");
    await fireEvent.press(sheetSend());
    expect(sendFeedback).toHaveBeenCalledTimes(1);
    expect(sendFeedback).toHaveBeenCalledWith({
      kind: "session",
      mood: "good",
      comment: "  Loved it  ",
      provider: "claude",
      model: "claude-sonnet-5-5",
      prompt: "Make me a playlist",
      tracksRequested: 10,
      tracksFound: 7,
    });
    expect(await screen.findByText(en.session.done)).toBeTruthy();
    expect(onRequestClose).not.toHaveBeenCalled();
    await act(() => {
      jest.advanceTimersByTime(motion.duration.notice + 1);
    });
    await waitFor(() => {
      expect(onRequestClose).toHaveBeenCalledTimes(1);
    });
    jest.useRealTimers();
  });

  it("sends no amounts when the session had no resolved playlist", async () => {
    const { sendFeedback } = await setup({ outcomes: [answerOf("one")] });
    await ask("Hello");
    await screen.findByText("one");
    await closeChat();
    await screen.findByText(en.session.title);
    await fireEvent.press(mood(en.session.moods.bad));
    await fireEvent.press(sheetSend());
    const sent = sendFeedback.mock.calls[0]?.[0];
    expect(sent).toMatchObject({ kind: "session", mood: "bad", prompt: "Hello" });
    expect(sent).toMatchObject({ tracksRequested: undefined, tracksFound: undefined });
  });

  it.each([
    ["rate limited", { kind: "api_failure", reason: "rate_limited" } as const],
    ["a transport failure", { kind: "transport_failure", cause: "timeout" } as const],
  ])("a failed send (%s) still draws the thanks and no error", async (_name, outcome) => {
    await setup({ outcomes: [answerOf("one")], sendFeedback: () => Promise.resolve(outcome) });
    await ask("Hello");
    await screen.findByText("one");
    await closeChat();
    await screen.findByText(en.session.title);
    await fireEvent.press(mood(en.session.moods.good));
    await fireEvent.press(sheetSend());
    expect(await screen.findByText(en.session.done)).toBeTruthy();
    expect(screen.queryByText(resources.en.common.error.generic)).toBeNull();
  });
});

describe("the stored conversation", () => {
  const storedPlaylist = {
    id: 1,
    role: "ai",
    kind: "playlist",
    reply: playlistReplyOf("Night drive"),
    playlistId: "ai-5-1",
    origin: { prompt: "make it", provider: "claude", model: "claude-sonnet-5-5" },
    resolution: { state: "resolved", found: songs(3), notFound: 0 },
    vote: null,
  } as const;

  async function seedConversation(ctx: ReturnType<typeof makeCore>, saved: boolean) {
    await ctx.aiHistory.start();
    await ctx.aiHistory.append(1, { id: 0, role: "user", text: "make it" }, null, null);
    await ctx.aiHistory.append(1, storedPlaylist, 0, {
      provider: "claude",
      model: "claude-sonnet-5-5",
    });
    ctx.aiUnsavedPlaylists.put({
      id: "ai-5-1",
      title: "Night drive",
      cover: { family: "noche", hue: 5 },
      songs: songs(3),
    });
    if (saved) ctx.aiUnsavedPlaylists.markSaved("ai-5-1", "p-saved");
  }

  it("draws the stored entries of an earlier opening instead of the intro", async () => {
    await setup({
      seed: async (ctx) => {
        await ctx.aiHistory.start();
        await ctx.aiHistory.append(1, { id: 0, role: "user", text: "an old question" }, null, null);
        await ctx.aiHistory.append(
          1,
          { id: 1, role: "ai", kind: "answer", reply: { type: "answer", text: "an old answer" } },
          0,
          { provider: "claude", model: "claude-sonnet-5-5" },
        );
      },
    });
    expect(await screen.findByText("an old question")).toBeTruthy();
    expect(screen.getByText("an old answer")).toBeTruthy();
    expect(screen.queryByText(en.general.heading)).toBeNull();
  });

  it("draws the loading state while the conversation is read, with the field disabled", async () => {
    await setup({ aiHistory: { last: () => new Promise(() => undefined) } });
    expect(screen.getByRole("progressbar", { name: resources.en.common.loading })).toBeTruthy();
    expect(screen.queryByText(en.general.heading)).toBeNull();
    expect(field().props.editable).toBe(false);
  });

  it("draws a failed read as an AI message with Retry, which reads again", async () => {
    let reads = 0;
    const ctx = await setup({
      aiHistory: {
        last: () => {
          reads += 1;
          return Promise.resolve(
            reads === 1
              ? { kind: "storage_failure", cause: "read" }
              : { kind: "success", data: null },
          );
        },
      },
    });
    expect(await screen.findByText(en.historyUnavailable)).toBeTruthy();
    expect(screen.queryByText("storage_failure")).toBeNull();
    await fireEvent.press(screen.getByRole("link", { name: resources.en.common.retry }));
    expect(await screen.findByText(en.general.heading)).toBeTruthy();
    expect(ctx.aiHistory.last).toHaveBeenCalledTimes(2);
  });

  it("a send after a failed read draws the user's message and the failed-read message goes away", async () => {
    await setup({
      outcomes: [answerOf("fine")],
      aiHistory: { last: () => Promise.resolve({ kind: "storage_failure", cause: "read" }) },
    });
    expect(await screen.findByText(en.historyUnavailable)).toBeTruthy();
    await ask("typed anyway");
    expect(await screen.findByText("typed anyway")).toBeTruthy();
    expect(await screen.findByText("fine")).toBeTruthy();
    expect(screen.queryByText(en.historyUnavailable)).toBeNull();
  });

  it("the New conversation button is disabled with no messages and while an answer is on its way", async () => {
    const ctx = await setup({ hold: true });
    const button = () => screen.getByRole("button", { name: en.newConversation });
    expect(button()).toBeDisabled();
    await ask("hello");
    expect(button()).toBeDisabled();
    await act(() => {
      ctx.release.current(answerOf("hi"));
    });
    await screen.findByText("hi");
    expect(button()).toBeEnabled();
  });

  it("New conversation draws the empty intro again and the previous one stays stored", async () => {
    const ctx = await setup({ outcomes: [answerOf("hi")] });
    await ask("hello");
    await screen.findByText("hi");
    await fireEvent.press(screen.getByRole("button", { name: en.newConversation }));
    expect(await screen.findByText(en.general.heading)).toBeTruthy();
    expect(screen.queryByText("hello")).toBeNull();
    expect(ctx.aiHistory.start).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: en.newConversation })).toBeDisabled();
  });

  it("a card read back from a stored saved playlist reads Saved and offers no Save", async () => {
    const ctx = await setup({ seed: (c) => seedConversation(c, true) });
    expect(
      await screen.findByRole("button", { name: resources.en.aiChat.playlist.saved }),
    ).toBeDisabled();
    expect(screen.queryByRole("button", { name: resources.en.aiChat.playlist.save })).toBeNull();
    expect(ctx.createAiPlaylist).not.toHaveBeenCalled();
  });

  it("a card read back from an unsaved playlist still offers Save", async () => {
    await setup({ seed: (c) => seedConversation(c, false) });
    expect(
      await screen.findByRole("button", { name: resources.en.aiChat.playlist.save }),
    ).toBeTruthy();
  });

  it("a card read back with a stored vote draws the thanks without the thumbs and sends nothing", async () => {
    const ctx = await setup({
      seed: async (c) => {
        await seedConversation(c, false);
        await c.aiHistory.setVote(1, 1, { vote: "up" });
      },
    });
    expect(await screen.findByText(en.feedback.thanks)).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.feedback.up })).toBeNull();
    expect(screen.queryByRole("button", { name: en.feedback.down })).toBeNull();
    expect(ctx.sendFeedback).not.toHaveBeenCalled();
  });

  const reopen = async (ctx: ReturnType<typeof makeCore>) => {
    await screen.unmount();
    await render(
      <Wrapper core={ctx.core}>
        <Insets>
          <AiChatScreen track={null} onRequestClose={jest.fn()} onOpenPlaylist={jest.fn()} />
        </Insets>
      </Wrapper>,
    );
  };

  it("voting stores the vote and sends it once; reopened, the card draws the thanks without thumbs and sends no second vote", async () => {
    const ctx = await setup({ seed: (c) => seedConversation(c, false) });
    await fireEvent.press(await screen.findByRole("button", { name: en.feedback.up }));
    expect(await screen.findByText(en.feedback.thanks)).toBeTruthy();
    expect(ctx.sendFeedback).toHaveBeenCalledTimes(1);
    expect(ctx.aiHistory.setVote).toHaveBeenCalledWith(1, 1, { vote: "up" });
    await reopen(ctx);
    expect(await screen.findByText(en.feedback.thanks)).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.feedback.up })).toBeNull();
    expect(ctx.sendFeedback).toHaveBeenCalledTimes(1);
  });

  it("a vote whose send fails is stored: reopened, the thanks and no thumbs", async () => {
    const ctx = await setup({
      seed: (c) => seedConversation(c, false),
      sendFeedback: () => Promise.resolve({ kind: "api_failure", reason: "rate_limited" }),
    });
    await fireEvent.press(await screen.findByRole("button", { name: en.feedback.up }));
    expect(await screen.findByText(en.feedback.thanks)).toBeTruthy();
    await reopen(ctx);
    expect(await screen.findByText(en.feedback.thanks)).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.feedback.up })).toBeNull();
    expect(ctx.sendFeedback).toHaveBeenCalledTimes(1);
  });
});
