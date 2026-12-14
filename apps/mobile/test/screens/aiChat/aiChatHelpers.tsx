// apps/mobile/test/screens/aiChat/aiChatHelpers.tsx
//
// Test helper: fixtures for the AI chat tests: a store and a storage that make the chosen AI active with a fake key, the outcomes the chat service answers, and a loaded track.
//
// Tested:
// - Not a test itself; used by the AI chat screen, host and session tests
//
// What is covered:
// - apps/mobile/test/screens/aiChat, apps/mobile/test/queries/useAiChat.test.tsx and apps/mobile/test/app/(tabs)/_layout.test.tsx (fake keys only)
//
import type { AiAskOutcome, AiReply, PlayableTrack } from "@beatly/core";

import { memoryAiKeyStore, memoryStorage } from "../../helpers/core.tsx";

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
