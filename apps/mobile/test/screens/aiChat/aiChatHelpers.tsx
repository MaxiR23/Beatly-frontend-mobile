// apps/mobile/test/screens/aiChat/aiChatHelpers.tsx
//
// Test helper: fixtures for the AI chat tests: a store and a storage that make the chosen AI active with a fake key, the outcomes the chat service answers, and a loaded track.
//
// Tested:
// - Not a test itself; used by the AI chat screen, host and session tests
//
// What is covered:
// - apps/mobile/test/screens/aiChat, apps/mobile/test/queries/useAiChat.test.tsx and apps/mobile/test/app/(tabs)/_layout.test.tsx (fake keys only)
// - setup: the chat screen over a fake core with the AI answers, the resolves, the stored conversations and the reduce motion setting of a test; field, sendButton and ask: the message field, its send button and one message sent
//
import type {
  AiAskOutcome,
  AiHistoryService,
  AiReply,
  AiService,
  HttpOutcome,
  PlayableTrack,
  PlaylistsService,
  ResolveTracksResult,
  SearchSong,
  StoragePort,
} from "@beatly/core";
import { expect, jest } from "@jest/globals";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import { resources } from "../../../src/i18n/resources.ts";
import { usePlaylists } from "../../../src/queries/usePlaylists.ts";
import { AiChatScreen } from "../../../src/screens/aiChat/AiChatScreen.tsx";
import { makeCore, memoryAiKeyStore, memoryStorage, tiers, Wrapper } from "../../helpers/core.tsx";
import { Insets } from "../../helpers/insets.tsx";

const en = resources.en.aiChat;

export const FAKE_KEY = "sk-ant-FAKE-not-a-real-key-0000";

// The options of makeCore that make Claude active with a stored key and a chosen model.
export function activeAi() {
  const store = memoryAiKeyStore(JSON.stringify({ v: 1, provider: "claude", key: FAKE_KEY }));
  const storage = memoryStorage({
    "beatly-ai-selection": JSON.stringify({
      provider: "claude",
      model: { id: "claude-sonnet-5-5", name: "Claude Sonnet" },
      recommendedId: "claude-sonnet-5-5",
    }),
  });
  return { aiKeyStore: store.port, storage, memory: store };
}

const base = { provider: "claude", model: "claude-sonnet-5-5" } as const;

export const answerOf = (text: string): AiAskOutcome => ({
  kind: "reply",
  reply: { type: "answer", text },
  ...base,
});

export const refusalOutcome: AiAskOutcome = { kind: "reply", reply: { type: "refusal" }, ...base };

export function playlistReply(title: string): Extract<AiReply, { type: "playlist" }> {
  return {
    type: "playlist",
    title,
    tracks: Array.from({ length: 10 }, (_, n) => ({
      artist: `Artist ${String(n)}`,
      title: `Song ${String(n)}`,
    })),
    cover: { family: "noche", hue: 0 },
  };
}

export const playlistOutcome = (title: string): AiAskOutcome => ({
  kind: "reply",
  reply: playlistReply(title),
  ...base,
});

export const track: PlayableTrack = {
  trackId: "t1",
  title: "Blue Song",
  artists: [
    { id: "ar1", name: "Ann" },
    { id: "ar2", name: "Bo" },
  ],
  album: "Blue Album",
  albumId: "a1",
  coverUrl: null,
  image: null,
  durationSeconds: 100,
};

// n songs of the catalog, as the resolve route returns them.
export const songs = (n: number): SearchSong[] =>
  Array.from({ length: n }, (_, i) => ({
    track_id: `found${String(i)}`,
    title: `Song ${String(i)}`,
    artists: [{ id: `ar${String(i)}`, name: `Artist ${String(i)}` }],
    album: "Album",
    album_id: "al1",
    duration_seconds: 180,
    thumbnail_url: `test://img/found${String(i)}`,
    image: tiers(`found${String(i)}`),
  }));

export const resolved = (found: SearchSong[], notFound = 0): HttpOutcome<ResolveTracksResult> => ({
  kind: "success",
  data: { found, not_found: notFound },
  maxAgeSeconds: 0,
});

function PlaylistsProbe() {
  usePlaylists();
  return null;
}

export async function setup(
  options: {
    outcomes?: readonly AiAskOutcome[];
    resolves?: readonly HttpOutcome<ResolveTracksResult>[];
    createAiPlaylist?: PlaylistsService["createAiPlaylist"];
    sendFeedback?: AiService["sendFeedback"];
    storage?: StoragePort;
    withTrack?: boolean;
    hold?: boolean;
    // Holds every resolve the queue of resolves does not answer, until releaseResolve.
    holdResolve?: boolean;
    // The system asks for reduced motion.
    reduceMotion?: boolean;
    // Renders under the iOS window's insets (bottom 34) instead of zero ones.
    windowInsets?: boolean;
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
  const releaseResolve: { current: (outcome: HttpOutcome<ResolveTracksResult>) => void } = {
    current: () => undefined,
  };
  if (options.reduceMotion === true) {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  }
  const ctx = makeCore({
    resolveTracks: () => {
      const next = resolves.shift();
      if (next === undefined && options.holdResolve === true) {
        return new Promise<HttpOutcome<ResolveTracksResult>>((resolve) => {
          releaseResolve.current = resolve;
        });
      }
      return Promise.resolve(next ?? ({ kind: "transport_failure", cause: "network" } as const));
    },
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
      <Insets tab={options.windowInsets === true}>
        <AiChatScreen
          track={options.fixed ?? null}
          onRequestClose={onRequestClose}
          onOpenPlaylist={onOpenPlaylist}
        />
      </Insets>
    </Wrapper>,
  );
  if (options.reduceMotion === true) {
    await act(async () => {
      await Promise.resolve();
    });
  }
  return { ...ctx, onRequestClose, onOpenPlaylist, release, releaseResolve };
}

export const field = () => screen.getByLabelText(en.fieldLabel);
export const sendButton = () => screen.getByRole("button", { name: en.send });
// The sent text leaves the field first, so the message is sent once the field is empty again.
export const ask = async (text: string) => {
  await fireEvent.changeText(field(), text);
  await fireEvent.press(sendButton());
  await waitFor(() => {
    expect(field().props.value).toBe("");
  });
};

interface SeedSpec {
  text: string;
  // Milliseconds since the epoch of its last update.
  at: number;
  kind?: "playlist" | "question";
  pinned?: boolean;
}

// Stores conversations in the fake history, oldest first (its clock only moves forward), each with a question and its answer; returns their ids in the same order.
export async function seedConversations(
  ctx: ReturnType<typeof makeCore>,
  specs: readonly SeedSpec[],
): Promise<number[]> {
  const ids: number[] = [];
  const now = jest.spyOn(Date, "now");
  try {
    for (const spec of specs) {
      now.mockReturnValue(spec.at);
      const started = await ctx.aiHistory.start();
      if (started.kind !== "success") throw new Error("seed");
      const { id } = started.data;
      ids.push(id);
      await ctx.aiHistory.append(id, { id: 0, role: "user", text: spec.text }, null, null);
      await ctx.aiHistory.append(
        id,
        spec.kind === "playlist"
          ? {
              id: 1,
              role: "ai",
              kind: "playlist",
              reply: playlistReply("Seeded"),
              playlistId: `ai-${String(id)}-1`,
              origin: { prompt: spec.text, ...base },
              resolution: { state: "failed" },
              vote: null,
            }
          : {
              id: 1,
              role: "ai",
              kind: "answer",
              reply: { type: "answer", text: `re: ${spec.text}` },
            },
        0,
        null,
      );
      if (spec.pinned === true) await ctx.aiHistory.pin([id]);
    }
  } finally {
    now.mockRestore();
  }
  return ids;
}
