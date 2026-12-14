// apps/mobile/test/screens/aiChat/AiChatScreen.test.tsx
//
// Tests for the AI chat screen.
//
// Tested:
// - AiChatScreen
//
// What is covered:
// - the header: the close arrow calling onRequestClose and "Early Beta"; the Android back doing the same
// - with a track loaded: "Now playing" with its line, the bars in the AI's accent, the song heading and subheading and the four labelled suggestions in order, the song placeholder; with none: no card and the general set and placeholder
// - opened about a song from the track menu: "About this song", that song as context and its suggestions, the menu subheading, the bars only while it is the loaded one
// - a suggestion sending its translated label, the user's bubble, the typing indicator with its label while an answer is on its way, the answer bubble, the message field sending and clearing
// - the track context and the history passed to the chat service
// - AI text drawn as plain text: markup and a link in a reply are shown as written and nothing in the bubble is a link
// - a refusal, an invalid reply with its retry, an unanswered one with its retry (the same message sent again), a rejected key
// - a playlist request: the card with its cover, title, "Beatly · 10 songs", Play and Save; Play plays the found songs under the ai source; Save creates the playlist once and reads Saved, disabled; a failed save shows the generic error and Save again; none found draws its line and no card; rate limited draws its line and no retry; a failed resolve draws could not answer and its retry resolves again without asking the AI
// - the field's limit of 500 characters and the line under it
//
// Run with: pnpm --filter @beatly/mobile test -- AiChatScreen
//
// SEE: apps/mobile/src/screens/aiChat/AiChatScreen.tsx

import type {
  AiAskOutcome,
  HttpOutcome,
  PlayableTrack,
  PlaylistsService,
  ResolveTracksResult,
} from "@beatly/core";
import { color } from "@beatly/ui";
import { afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { BackHandler } from "react-native";

import { i18n } from "../../../src/adapters/i18n.ts";
import { resources } from "../../../src/i18n/resources.ts";
import { AiChatScreen } from "../../../src/screens/aiChat/AiChatScreen.tsx";
import { flatStyle } from "../../helpers/flatStyle.ts";
import { makeCore, Wrapper } from "../../helpers/core.tsx";
import { Insets } from "../../helpers/insets.tsx";
import {
  answerOf,
  playlistOutcome,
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

async function setup(
  options: {
    outcomes?: readonly AiAskOutcome[];
    resolves?: readonly HttpOutcome<ResolveTracksResult>[];
    createAiPlaylist?: PlaylistsService["createAiPlaylist"];
    withTrack?: boolean;
    hold?: boolean;
    // The song the chat was opened about from the track menu.
    fixed?: PlayableTrack;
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
  const onRequestClose = jest.fn();
  await render(
    <Wrapper core={ctx.core}>
      <Insets>
        <AiChatScreen track={options.fixed ?? null} onRequestClose={onRequestClose} />
      </Insets>
    </Wrapper>,
  );
  return { ...ctx, onRequestClose, release };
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
    expect(screen.getByLabelText("Night drive")).toBeTruthy();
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
