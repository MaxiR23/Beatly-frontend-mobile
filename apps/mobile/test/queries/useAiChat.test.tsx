// apps/mobile/test/queries/useAiChat.test.tsx
//
// Tests for the AI chat session hook.
//
// Tested:
// - useAiChatSession
//
// What is covered:
// - an answer, a playlist and a refusal drawn as AI entries after the user's, hadReply true once any reply came back
// - an invalid reply, a key the AI rejected (or none stored), a failed request and a storage failure drawn as their own AI entries, hadReply staying false
// - the history sent holds only the exchanges that got a reply: a request that failed is not in it, the new message and the track context go with every ask
// - a playlist reply resolved before it is drawn (typing meanwhile), its entry holding the found songs, the not found count and the origin (prompt, AI, model); found [] kept as a resolved entry; rate_limited and any other failure as their own resolutions; resolveAgain resolving the same tracks without asking the AI; a playlist reply counting as a reply and entering the history even when the resolve fails
// - a resolved playlist with songs put in core's in-memory store of unsaved playlists under its entry's playlistId with its title, cover and songs only (also after a successful resolveAgain), nothing put for a none-found, rate limited or failed resolve, and the store kept when the hook unmounts, nothing of the unsaved playlist written to the storage
// - lastOrigin following the last reply of any type (the user's request, the AI and the model), null until one comes
// - retry resending the same message without drawing it twice and dropping the failed entry
// - a blank message and a message sent while another is pending ignored
// - no message, reply or key in the query cache or the mutation cache (the chat never goes through TanStack Query)
// - Not applicable: the cache time from Cache-Control, because nothing of the chat is cached and no Beatly route is read
//
// Run with: pnpm --filter @beatly/mobile test -- useAiChat
//
// SEE: apps/mobile/src/queries/useAiChat.ts

import type {
  AiAskInput,
  AiAskOutcome,
  HttpOutcome,
  ResolveTracksResult,
  StoragePort,
} from "@beatly/core";
import { describe, expect, it } from "@jest/globals";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useAiChatSession } from "../../src/queries/useAiChat.ts";
import { createTestQueryClient } from "../helpers/queryClient.ts";
import { makeCore, memoryStorage, Wrapper } from "../helpers/core.tsx";
import {
  answerOf,
  FAKE_KEY,
  playlistOutcome,
  playlistReply,
  refusalOutcome,
  resolved,
  songs,
} from "../screens/aiChat/aiChatHelpers.tsx";

const context = { title: "Blue Song", artist: "Ann, Bo", album: "Blue Album" };

async function setup(
  outcomes: readonly AiAskOutcome[],
  withContext = true,
  resolves: readonly HttpOutcome<ResolveTracksResult>[] = [],
) {
  const queue = [...outcomes];
  const resolveQueue = [...resolves];
  const ctx = makeCore({
    resolveTracks: () =>
      Promise.resolve(
        resolveQueue.shift() ?? ({ kind: "transport_failure", cause: "network" } as const),
      ),
    aiAsk: () => Promise.resolve(queue.shift() ?? ({ kind: "failed", cause: "network" } as const)),
  });
  const client = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Wrapper core={ctx.core} client={client}>
      {children}
    </Wrapper>
  );
  const view = await renderHook(() => useAiChatSession(withContext ? context : null), { wrapper });
  return { ...ctx, client, view };
}

const sendAndWait = async (view: Awaited<ReturnType<typeof setup>>["view"], text: string) => {
  await act(() => {
    view.result.current.send(text);
  });
  await waitFor(() => {
    expect(view.result.current.pending).toBe(false);
  });
};

describe("useAiChatSession", () => {
  it("draws the user's message and then an answer, a playlist or a refusal", async () => {
    const { view } = await setup([
      answerOf("It is about the sea."),
      playlistOutcome("Night"),
      refusalOutcome,
    ]);
    expect(view.result.current.entries).toEqual([]);
    expect(view.result.current.hadReply).toBe(false);
    await sendAndWait(view, "What is it about?");
    await sendAndWait(view, "Make me a playlist");
    await sendAndWait(view, "What is the capital of France?");
    const entries = view.result.current.entries;
    expect(entries.map((e) => (e.role === "user" ? e.text : e.kind))).toEqual([
      "What is it about?",
      "answer",
      "Make me a playlist",
      "playlist",
      "What is the capital of France?",
      "refusal",
    ]);
    const answer = entries[1];
    expect(answer?.role === "ai" && "reply" in answer ? answer.reply : null).toEqual({
      type: "answer",
      text: "It is about the sea.",
    });
    expect(view.result.current.hadReply).toBe(true);
  });

  it.each<[string, AiAskOutcome, string]>([
    ["invalid", { kind: "invalid" }, "invalid"],
    ["key_rejected", { kind: "key_rejected" }, "key_rejected"],
    ["no_key", { kind: "no_key" }, "key_rejected"],
    ["failed", { kind: "failed", cause: "timeout" }, "unanswered"],
    ["storage_failure", { kind: "storage_failure", cause: "read" }, "unanswered"],
  ])(
    "draws a rejected or failed outcome (%s) as its own AI entry and no reply",
    async (_name: string, outcome: AiAskOutcome, kind: string) => {
      const { view } = await setup([outcome]);
      await sendAndWait(view, "Hello");
      const [user, ai] = view.result.current.entries;
      expect(user).toMatchObject({ role: "user", text: "Hello" });
      expect(ai).toMatchObject({ role: "ai", kind, forId: user?.id ?? -1 });
      expect(view.result.current.hadReply).toBe(false);
    },
  );

  it("lastOrigin is null until a reply comes and then follows the last reply of any type", async () => {
    const { view } = await setup([
      { kind: "failed", cause: "network" },
      answerOf("first"),
      refusalOutcome,
    ]);
    expect(view.result.current.lastOrigin).toBeNull();
    await sendAndWait(view, "lost request");
    expect(view.result.current.lastOrigin).toBeNull();
    await sendAndWait(view, "What is it about?");
    expect(view.result.current.lastOrigin).toEqual({
      prompt: "What is it about?",
      provider: "claude",
      model: "claude-sonnet-5-5",
    });
    await sendAndWait(view, "Capital of France?");
    expect(view.result.current.lastOrigin?.prompt).toBe("Capital of France?");
  });

  it("sends the new message with the track context and no history at the start", async () => {
    const { view, aiAsk } = await setup([answerOf("ok")]);
    await sendAndWait(view, "  What is it about?  ");
    expect(aiAsk).toHaveBeenCalledTimes(1);
    const input: AiAskInput | undefined = aiAsk.mock.calls[0]?.[0];
    expect(input).toEqual({ history: [], message: "What is it about?", context });
  });

  it("sends no context when nothing is playing", async () => {
    const { view, aiAsk } = await setup([answerOf("ok")], false);
    await sendAndWait(view, "Hello");
    expect(aiAsk.mock.calls[0]?.[0].context).toBeNull();
  });

  it("keeps only the exchanges that got a reply in the history sent", async () => {
    const { view, aiAsk } = await setup([
      answerOf("first reply"),
      { kind: "failed", cause: "network" },
      answerOf("third reply"),
    ]);
    await sendAndWait(view, "one");
    await sendAndWait(view, "two");
    await sendAndWait(view, "three");
    expect(aiAsk.mock.calls[2]?.[0].history).toEqual([
      { role: "user", text: "one" },
      { role: "assistant", reply: { type: "answer", text: "first reply" } },
    ]);
    expect(aiAsk.mock.calls[2]?.[0].message).toBe("three");
  });

  it("retries the same message without drawing it twice and drops the failed entry", async () => {
    const { view, aiAsk } = await setup([{ kind: "invalid" }, answerOf("now it works")]);
    await sendAndWait(view, "Make me a playlist");
    const failed = view.result.current.entries[1];
    expect(failed).toMatchObject({ kind: "invalid" });
    const userId = view.result.current.entries[0]?.id ?? -1;
    await act(() => {
      view.result.current.retry(userId);
    });
    await waitFor(() => {
      expect(view.result.current.pending).toBe(false);
    });
    expect(aiAsk.mock.calls[1]?.[0].message).toBe("Make me a playlist");
    expect(view.result.current.entries.map((e) => (e.role === "user" ? "user" : e.kind))).toEqual([
      "user",
      "answer",
    ]);
  });

  it("ignores a blank message", async () => {
    const { view, aiAsk } = await setup([answerOf("ok")]);
    await act(() => {
      view.result.current.send("   ");
    });
    expect(aiAsk).not.toHaveBeenCalled();
    expect(view.result.current.entries).toEqual([]);
  });

  it("ignores a message sent while an answer is on its way", async () => {
    let finish: (outcome: AiAskOutcome) => void = () => undefined;
    const ctx = makeCore({
      aiAsk: () =>
        new Promise<AiAskOutcome>((resolve) => {
          finish = resolve;
        }),
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core}>{children}</Wrapper>
    );
    const view = await renderHook(() => useAiChatSession(null), { wrapper });
    await act(() => {
      view.result.current.send("first");
    });
    expect(view.result.current.pending).toBe(true);
    await act(() => {
      view.result.current.send("second");
    });
    expect(ctx.aiAsk).toHaveBeenCalledTimes(1);
    await act(() => {
      finish(answerOf("done"));
    });
    await waitFor(() => {
      expect(view.result.current.pending).toBe(false);
    });
    expect(view.result.current.entries).toHaveLength(2);
  });

  it("leaves no message or reply in the query or the mutation cache", async () => {
    const { view, client } = await setup([answerOf("a secret reply")]);
    await sendAndWait(view, "a secret question");
    const cached = JSON.stringify([
      client
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
      client
        .getMutationCache()
        .getAll()
        .map((mutation) => [mutation.state.variables, mutation.state.data]),
    ]);
    expect(cached).not.toContain("a secret question");
    expect(cached).not.toContain("a secret reply");
    expect(cached).not.toContain(FAKE_KEY);
    expect(client.getMutationCache().getAll()).toHaveLength(0);
  });

  it("resolves a playlist reply before drawing it and keeps found, not found and the origin", async () => {
    const { view, resolveTracks } = await setup([playlistOutcome("Night drive")], true, [
      resolved(songs(8), 2),
    ]);
    await sendAndWait(view, "A night drive");
    expect(resolveTracks).toHaveBeenCalledWith(playlistReply("Night drive").tracks);
    const entry = view.result.current.entries[1];
    expect(entry).toMatchObject({
      kind: "playlist",
      origin: { prompt: "A night drive", provider: "claude", model: "claude-sonnet-5-5" },
      resolution: { state: "resolved", notFound: 2 },
    });
    expect(entry?.role === "ai" && entry.kind === "playlist" && entry.resolution).toMatchObject({
      found: songs(8),
    });
  });

  it("keeps typing while the tracks resolve", async () => {
    let release: (outcome: HttpOutcome<ResolveTracksResult>) => void = () => undefined;
    const ctx = makeCore({
      aiAsk: () => Promise.resolve(playlistOutcome("Night drive")),
      resolveTracks: () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core}>{children}</Wrapper>
    );
    const view = await renderHook(() => useAiChatSession(null), { wrapper });
    await act(() => {
      view.result.current.send("A night drive");
    });
    await waitFor(() => {
      expect(ctx.resolveTracks).toHaveBeenCalled();
    });
    expect(view.result.current.pending).toBe(true);
    expect(view.result.current.entries).toHaveLength(1);
    await act(() => {
      release(resolved(songs(3)));
    });
    await waitFor(() => {
      expect(view.result.current.pending).toBe(false);
    });
    expect(view.result.current.entries).toHaveLength(2);
  });

  it("found [] gives a resolved entry with no songs", async () => {
    const { view } = await setup([playlistOutcome("Night")], true, [resolved([], 10)]);
    await sendAndWait(view, "x");
    expect(view.result.current.entries[1]).toMatchObject({
      kind: "playlist",
      resolution: { state: "resolved", found: [], notFound: 10 },
    });
  });

  it("rate_limited gives a rate_limited entry and any other failure a failed one", async () => {
    const { view } = await setup([playlistOutcome("A"), playlistOutcome("B")], true, [
      { kind: "api_failure", reason: "rate_limited" },
      { kind: "api_failure", reason: "upstream_timeout" },
    ]);
    await sendAndWait(view, "one");
    await sendAndWait(view, "two");
    const states = view.result.current.entries.flatMap((e) =>
      e.role === "ai" && e.kind === "playlist" ? [e.resolution.state] : [],
    );
    expect(states).toEqual(["rate_limited", "failed"]);
  });

  it("a failed resolve counts as a reply, enters the history, and resolveAgain resolves the same tracks without asking the AI", async () => {
    const { view, aiAsk, resolveTracks } = await setup(
      [playlistOutcome("Night"), answerOf("ok")],
      true,
      [{ kind: "transport_failure", cause: "timeout" }, resolved(songs(10))],
    );
    await sendAndWait(view, "make it");
    expect(view.result.current.hadReply).toBe(true);
    const failed = view.result.current.entries[1];
    expect(failed).toMatchObject({ kind: "playlist", resolution: { state: "failed" } });
    await act(() => {
      void view.result.current.resolveAgain(failed?.id ?? -1);
    });
    await waitFor(() => {
      expect(view.result.current.pending).toBe(false);
    });
    expect(resolveTracks).toHaveBeenCalledTimes(2);
    expect(resolveTracks.mock.calls[1]?.[0]).toEqual(resolveTracks.mock.calls[0]?.[0]);
    expect(aiAsk).toHaveBeenCalledTimes(1);
    expect(view.result.current.entries[1]).toMatchObject({
      resolution: { state: "resolved" },
    });
    await sendAndWait(view, "thanks");
    expect(aiAsk.mock.calls[1]?.[0].history).toEqual([
      { role: "user", text: "make it" },
      { role: "assistant", reply: playlistReply("Night") },
    ]);
  });

  it("puts a resolved playlist with songs in the store under its playlistId, with its title, cover and songs only", async () => {
    const { view, aiUnsavedPlaylists } = await setup([playlistOutcome("Night drive")], true, [
      resolved(songs(3), 1),
    ]);
    await sendAndWait(view, "A night drive");
    const entry = view.result.current.entries[1];
    const playlistId = entry?.role === "ai" && entry.kind === "playlist" ? entry.playlistId : "";
    expect(playlistId).toMatch(/^ai-\d+-\d+$/);
    expect(aiUnsavedPlaylists.get(playlistId)).toEqual({
      id: playlistId,
      title: "Night drive",
      cover: { family: "noche", hue: 0 },
      songs: songs(3),
      seen: { card: false, header: false },
    });
  });

  it("puts nothing for a none-found, rate limited or failed resolve", async () => {
    const { view, aiUnsavedPlaylists } = await setup(
      [playlistOutcome("A"), playlistOutcome("B"), playlistOutcome("C")],
      true,
      [
        resolved([], 10),
        { kind: "api_failure", reason: "rate_limited" },
        { kind: "transport_failure", cause: "network" },
      ],
    );
    await sendAndWait(view, "one");
    await sendAndWait(view, "two");
    await sendAndWait(view, "three");
    for (const entry of view.result.current.entries) {
      if (entry.role === "ai" && entry.kind === "playlist") {
        expect(aiUnsavedPlaylists.get(entry.playlistId)).toBeNull();
      }
    }
  });

  it("puts it after a successful resolveAgain", async () => {
    const { view, aiUnsavedPlaylists } = await setup([playlistOutcome("Night")], true, [
      { kind: "transport_failure", cause: "timeout" },
      resolved(songs(2)),
    ]);
    await sendAndWait(view, "make it");
    const failed = view.result.current.entries[1];
    const playlistId = failed?.role === "ai" && failed.kind === "playlist" ? failed.playlistId : "";
    expect(aiUnsavedPlaylists.get(playlistId)).toBeNull();
    await act(() => {
      void view.result.current.resolveAgain(failed?.id ?? -1);
    });
    await waitFor(() => {
      expect(aiUnsavedPlaylists.get(playlistId)?.songs).toEqual(songs(2));
    });
  });

  it("keeps the store when the hook unmounts", async () => {
    const { view, aiUnsavedPlaylists } = await setup([playlistOutcome("Night")], true, [
      resolved(songs(2)),
    ]);
    await sendAndWait(view, "make it");
    const entry = view.result.current.entries[1];
    const playlistId = entry?.role === "ai" && entry.kind === "playlist" ? entry.playlistId : "";
    await view.unmount();
    expect(aiUnsavedPlaylists.get(playlistId)).not.toBeNull();
  });

  it("writes nothing of the unsaved playlist to the storage", async () => {
    const written: string[] = [];
    const base = memoryStorage();
    const storage: StoragePort = {
      ...base,
      set: (key, value) => {
        written.push(`${key}=${value}`);
        return base.set(key, value);
      },
    };
    const ctx = makeCore({
      storage,
      resolveTracks: () => Promise.resolve(resolved(songs(2))),
      aiAsk: () => Promise.resolve(playlistOutcome("Night drive")),
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core}>{children}</Wrapper>
    );
    const view = await renderHook(() => useAiChatSession(null), { wrapper });
    await sendAndWait(view, "make it");
    const entry = view.result.current.entries[1];
    const playlistId = entry?.role === "ai" && entry.kind === "playlist" ? entry.playlistId : "";
    expect(ctx.aiUnsavedPlaylists.get(playlistId)).not.toBeNull();
    expect(written.join("\n")).not.toContain("Night drive");
    expect(written.join("\n")).not.toContain(playlistId);
    expect(written.join("\n")).not.toContain("found0");
  });
});
