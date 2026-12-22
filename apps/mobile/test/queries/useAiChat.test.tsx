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
// - resolving: true (with pending) while a playlist reply is resolved and while resolveAgain resolves, false once the entry is drawn, and never set for an answer or a refusal; no state set after the hook unmounted
// - a playlist reply resolved before it is drawn (typing meanwhile), its entry holding the found songs, the not found count and the origin (prompt, AI, model); found [] kept as a resolved entry; rate_limited and any other failure as their own resolutions; resolveAgain resolving the same tracks without asking the AI; a playlist reply counting as a reply and entering the history even when the resolve fails
// - a resolved playlist with songs put in core's in-memory store of unsaved playlists under its entry's playlistId with its title, cover and songs only (also after a successful resolveAgain), nothing put for a none-found, rate limited or failed resolve, and the store kept when the hook unmounts, nothing of the unsaved playlist written to the storage
// - the fill of the colors asked for with the playlist's id after a resolve with songs, and not for none found, rate limited or failed
// - lastOrigin following the last reply of any type (the user's request, the AI and the model), null until one comes
// - retry resending the same message without drawing it twice and dropping the failed entry
// - a blank message and a message sent while another is pending ignored
// - the stored conversation: read when the hook mounts (loading, then ready; a failed read drawn as failed and read again by reload), continued when the hook mounts again with the same entries and the stored history sent with the next message; the first message starts a conversation and stores the user entry and the reply with their AI and model; startNew starts an empty conversation while the previous stays stored, and is ignored with no entries or while an answer is on its way; retry removes the failed answer from the history; resolveAgain stores the new resolution; the playlist id is ai-<created_at>-<seq>; a failed write still draws the answer
// - a send after a failed read starting a new conversation (load becomes ready); the question and its answer's place stored when it is sent (reserve) and the answer stored in that place when it lands (fill), also after the hook unmounted (each kind of answer, a late playlist put in the unsaved store only when its place was still there, never after Delete history or a retry in a later opening), no seq collision with the next openings, the place read as unanswered when the answer never landed
// - vote marking the playlist entry and storing it once; a second vote and a vote on an entry that is not a playlist ignored
// - open(id): reading another conversation (currentId, the entries, the stored history sent with the next message, the next send reserving in that conversation), ignored for the one already open, a gone one drawn as an empty ready chat, a failed one drawn as failed with nothing of the conversation before it left drawn or in the history of the next send, and read again by reload; an answer on its way when another conversation is opened is stored in its own place (fill) and never drawn, with no working line; a send that starts a conversation before open lands goes to the started conversation and leaves the opened one current
// - leave(id): the open conversation deleted empties the chat and starts a new conversation as New conversation does (canStartNew false); an answer on its way is stored in the left conversation and never drawn; ignored for a conversation that is not the open one; restore(id) reads it again, and does nothing once something was sent; canStartNew follows the open conversation; resolveAgain after open does not draw or store into the opened one
// - no message, reply or key in the query cache or the mutation cache (the chat never goes through TanStack Query)
// - Not applicable: the cache time from Cache-Control, because nothing of the chat is cached and no Beatly route is read
//
// Run with: pnpm --filter @beatly/mobile test -- useAiChat
//
// SEE: apps/mobile/src/queries/useAiChat.ts

import type {
  AiAskInput,
  AiAskOutcome,
  AiConversation,
  AiHistoryService,
  HttpOutcome,
  ResolveTracksResult,
  StoragePort,
} from "@beatly/core";
import { describe, expect, it, jest } from "@jest/globals";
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
  history: Partial<AiHistoryService> = {},
  waitReady = true,
) {
  const queue = [...outcomes];
  const resolveQueue = [...resolves];
  const ctx = makeCore({
    resolveTracks: () =>
      Promise.resolve(
        resolveQueue.shift() ?? ({ kind: "transport_failure", cause: "network" } as const),
      ),
    aiAsk: () => Promise.resolve(queue.shift() ?? ({ kind: "failed", cause: "network" } as const)),
    aiHistory: history,
  });
  const client = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Wrapper core={ctx.core} client={client}>
      {children}
    </Wrapper>
  );
  const view = await renderHook(() => useAiChatSession(withContext ? context : null), { wrapper });
  if (waitReady) {
    await waitFor(() => {
      expect(view.result.current.load).toBe("ready");
    });
  }
  return { ...ctx, client, view, wrapper };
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

  it("reports resolving while a playlist reply resolves and while resolveAgain resolves, never for an answer", async () => {
    const held: { current: (outcome: HttpOutcome<ResolveTracksResult>) => void } = {
      current: () => undefined,
    };
    const queue = [playlistOutcome("Night drive"), answerOf("just an answer"), refusalOutcome];
    const ctx = makeCore({
      aiAsk: () =>
        Promise.resolve(queue.shift() ?? ({ kind: "failed", cause: "network" } as const)),
      resolveTracks: () =>
        new Promise((resolve) => {
          held.current = resolve;
        }),
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core}>{children}</Wrapper>
    );
    const view = await renderHook(() => useAiChatSession(null), { wrapper });
    await waitFor(() => {
      expect(view.result.current.load).toBe("ready");
    });
    expect(view.result.current.resolving).toBe(false);
    await act(() => {
      view.result.current.send("A night drive");
    });
    await waitFor(() => {
      expect(view.result.current.resolving).toBe(true);
    });
    expect(view.result.current.pending).toBe(true);
    await act(() => {
      held.current({ kind: "transport_failure", cause: "timeout" });
    });
    await waitFor(() => {
      expect(view.result.current.pending).toBe(false);
    });
    expect(view.result.current.resolving).toBe(false);
    const failed = view.result.current.entries[1];
    await act(() => {
      void view.result.current.resolveAgain(failed?.id ?? -1);
    });
    expect(view.result.current.resolving).toBe(true);
    expect(view.result.current.pending).toBe(true);
    await act(() => {
      held.current(resolved(songs(3)));
    });
    await waitFor(() => {
      expect(view.result.current.pending).toBe(false);
    });
    expect(view.result.current.resolving).toBe(false);
    await sendAndWait(view, "an answer please");
    expect(view.result.current.resolving).toBe(false);
    await sendAndWait(view, "capital of France");
    expect(view.result.current.resolving).toBe(false);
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
    const { view, aiUnsavedPlaylists, aiPlaylistColors } = await setup(
      [playlistOutcome("Night drive")],
      true,
      [resolved(songs(3), 1)],
    );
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
    expect(aiPlaylistColors.fill).toHaveBeenCalledWith(playlistId);
  });

  it("puts nothing for a none-found, rate limited or failed resolve", async () => {
    const { view, aiUnsavedPlaylists, aiPlaylistColors } = await setup(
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
    expect(aiPlaylistColors.fill).not.toHaveBeenCalled();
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
    await waitFor(() => {
      expect(view.result.current.load).toBe("ready");
    });
    await sendAndWait(view, "make it");
    const entry = view.result.current.entries[1];
    const playlistId = entry?.role === "ai" && entry.kind === "playlist" ? entry.playlistId : "";
    expect(ctx.aiUnsavedPlaylists.get(playlistId)).not.toBeNull();
    expect(written.join("\n")).not.toContain("Night drive");
    expect(written.join("\n")).not.toContain(playlistId);
    expect(written.join("\n")).not.toContain("found0");
  });

  describe("the stored conversation", () => {
    it("draws the loading state until the conversation is read", async () => {
      let release: (value: Awaited<ReturnType<AiHistoryService["last"]>>) => void = () => undefined;
      const { view } = await setup(
        [],
        true,
        [],
        {
          last: () =>
            new Promise((resolve) => {
              release = resolve;
            }),
        },
        false,
      );
      expect(view.result.current.load).toBe("loading");
      expect(view.result.current.canStartNew).toBe(false);
      await act(() => {
        release({ kind: "success", data: null });
      });
      await waitFor(() => {
        expect(view.result.current.load).toBe("ready");
      });
    });

    it("draws a failed read as failed, and reload reads again", async () => {
      let reads = 0;
      const { view, aiHistory } = await setup(
        [],
        true,
        [],
        {
          last: () => {
            reads += 1;
            return Promise.resolve(
              reads === 1
                ? { kind: "storage_failure", cause: "read" }
                : { kind: "success", data: null },
            );
          },
        },
        false,
      );
      await waitFor(() => {
        expect(view.result.current.load).toBe("failed");
      });
      expect(view.result.current.entries).toEqual([]);
      await act(() => {
        view.result.current.reload();
      });
      await waitFor(() => {
        expect(view.result.current.load).toBe("ready");
      });
      expect(aiHistory.last).toHaveBeenCalledTimes(2);
    });

    it("a send after a failed read starts a new conversation and stores the message", async () => {
      const { view, aiAsk, aiHistory } = await setup(
        [answerOf("Hi back")],
        true,
        [],
        { last: () => Promise.resolve({ kind: "storage_failure", cause: "read" }) },
        false,
      );
      await waitFor(() => {
        expect(view.result.current.load).toBe("failed");
      });
      await sendAndWait(view, "x");
      expect(aiAsk).toHaveBeenCalledTimes(1);
      expect(view.result.current.load).toBe("ready");
      expect(view.result.current.entries.map((e) => (e.role === "user" ? e.text : e.kind))).toEqual(
        ["x", "answer"],
      );
      expect(aiHistory.start).toHaveBeenCalledTimes(1);
      expect(aiHistory.reserve).toHaveBeenCalledTimes(1);
      expect(aiHistory.fill).toHaveBeenCalledTimes(1);
    });

    describe("an answer that lands after the chat closed", () => {
      async function openLate(resolve: HttpOutcome<ResolveTracksResult> = resolved(songs(2))) {
        const finishers: ((outcome: AiAskOutcome) => void)[] = [];
        const ctx = makeCore({
          aiAsk: () =>
            new Promise<AiAskOutcome>((done) => {
              finishers.push(done);
            }),
          resolveTracks: () => Promise.resolve(resolve),
        });
        const wrapper = ({ children }: { children: ReactNode }) => (
          <Wrapper core={ctx.core}>{children}</Wrapper>
        );
        const mount = async () => {
          const view = await renderHook(() => useAiChatSession(null), { wrapper });
          await waitFor(() => {
            expect(view.result.current.load).toBe("ready");
          });
          return view;
        };
        const first = await mount();
        await act(() => {
          first.result.current.send("one");
        });
        await waitFor(() => {
          expect(ctx.aiAsk).toHaveBeenCalledTimes(1);
        });
        await first.unmount();
        return { ctx, finishers, mount };
      }

      // Lands one answer and waits until its write settled.
      async function land(
        ctx: Awaited<ReturnType<typeof openLate>>["ctx"],
        finishers: Awaited<ReturnType<typeof openLate>>["finishers"],
        outcome: AiAskOutcome,
        // Which finisher lands, and the fill call that follows it.
        index = 0,
        n = 1,
      ) {
        await act(() => {
          finishers[index]?.(outcome);
        });
        await waitFor(() => {
          expect(ctx.aiHistory.fill).toHaveBeenCalledTimes(n);
        });
        await act(async () => {
          await ctx.aiHistory.fill.mock.results[n - 1]?.value;
        });
      }

      const labelOf = (entry: { role: string; kind?: string; text?: string }) =>
        entry.role === "user" ? entry.text : entry.kind;

      it("stores an answer that lands after the chat closed in its reserved place, and the next message never collides with it", async () => {
        const { ctx, finishers, mount } = await openLate();
        const second = await mount();
        // The reserved place reads as unanswered until the answer lands.
        expect(second.result.current.entries).toMatchObject([
          { id: 0, role: "user", text: "one" },
          { id: 1, role: "ai", kind: "unanswered", forId: 0 },
        ]);
        await land(ctx, finishers, answerOf("late"));
        await act(() => {
          second.result.current.send("two");
        });
        await waitFor(() => {
          expect(ctx.aiAsk).toHaveBeenCalledTimes(2);
        });
        await act(() => {
          finishers[1]?.(answerOf("on time"));
        });
        await waitFor(() => {
          expect(second.result.current.pending).toBe(false);
        });
        await second.unmount();
        const third = await mount();
        const ids = third.result.current.entries.map((entry) => entry.id);
        expect(ids).toEqual([0, 1, 2, 3]);
        expect(third.result.current.entries.map(labelOf)).toEqual([
          "one",
          "answer",
          "two",
          "answer",
        ]);
        const stored = await ctx.aiHistory.last();
        expect(stored.kind === "success" ? stored.data?.history : null).toEqual([
          { role: "user", text: "one" },
          { role: "assistant", reply: { type: "answer", text: "late" } },
          { role: "user", text: "two" },
          { role: "assistant", reply: { type: "answer", text: "on time" } },
        ]);
      });

      it.each<[string, AiAskOutcome, HttpOutcome<ResolveTracksResult>, string]>([
        ["answer", answerOf("late"), resolved(songs(2)), "answer"],
        ["playlist resolved", playlistOutcome("Night"), resolved(songs(2)), "playlist"],
        [
          "playlist rate limited",
          playlistOutcome("Night"),
          { kind: "api_failure", reason: "rate_limited" },
          "playlist",
        ],
        [
          "playlist failed resolve",
          playlistOutcome("Night"),
          { kind: "transport_failure", cause: "network" },
          "playlist",
        ],
        ["refusal", refusalOutcome, resolved(songs(2)), "refusal"],
        ["invalid", { kind: "invalid" }, resolved(songs(2)), "invalid"],
        ["key rejected", { kind: "key_rejected" }, resolved(songs(2)), "key_rejected"],
        ["failed", { kind: "failed", cause: "network" }, resolved(songs(2)), "unanswered"],
      ])(
        "a late %s lands after close and is stored in its place",
        async (_name, outcome, resolve, kind) => {
          const { ctx, finishers, mount } = await openLate(resolve);
          await land(ctx, finishers, outcome);
          const again = await mount();
          const entry = again.result.current.entries[1];
          expect(entry).toMatchObject({ id: 1, role: "ai", kind });
          if (entry?.role === "ai" && entry.kind === "playlist") {
            expect(entry.resolution).toEqual(
              resolve.kind === "success"
                ? { state: "resolved", found: songs(2), notFound: 0 }
                : resolve.kind === "api_failure"
                  ? { state: "rate_limited" }
                  : { state: "failed" },
            );
            expect(entry.vote).toBeNull();
          }
        },
      );

      it("a late playlist with songs is put in the unsaved store under ai-<created_at>-1", async () => {
        const { ctx, finishers } = await openLate();
        await land(ctx, finishers, playlistOutcome("Night"));
        const stored = await ctx.aiHistory.last();
        const createdAt = stored.kind === "success" ? (stored.data?.createdAt ?? -1) : -1;
        expect(ctx.aiUnsavedPlaylists.get(`ai-${String(createdAt)}-1`)?.songs).toEqual(songs(2));
      });

      it("a late playlist after Delete history is neither stored nor put", async () => {
        const { ctx, finishers } = await openLate();
        const put = jest.spyOn(ctx.aiUnsavedPlaylists, "put");
        await ctx.aiHistory.clear();
        await land(ctx, finishers, playlistOutcome("Night"));
        const stored = await ctx.aiHistory.last();
        expect(stored).toEqual({ kind: "success", data: null });
        expect(put).not.toHaveBeenCalled();
      });

      it("a late answer after a retry in a later opening is dropped", async () => {
        const { ctx, finishers, mount } = await openLate();
        const put = jest.spyOn(ctx.aiUnsavedPlaylists, "put");
        const second = await mount();
        await act(() => {
          second.result.current.retry(0);
        });
        await waitFor(() => {
          expect(ctx.aiAsk).toHaveBeenCalledTimes(2);
        });
        await act(() => {
          finishers[1]?.(answerOf("retry answer"));
        });
        await waitFor(() => {
          expect(second.result.current.pending).toBe(false);
        });
        await second.unmount();
        await land(ctx, finishers, playlistOutcome("Night"), 0, 2);
        const stored = await ctx.aiHistory.last();
        expect(stored.kind === "success" ? stored.data?.history : null).toEqual([
          { role: "user", text: "one" },
          { role: "assistant", reply: { type: "answer", text: "retry answer" } },
        ]);
        expect(put).not.toHaveBeenCalled();
      });

      it("the app closed in the middle: a new mount reads the reserved place as unanswered with forId", async () => {
        const { mount } = await openLate();
        const again = await mount();
        expect(again.result.current.entries[1]).toEqual({
          id: 1,
          role: "ai",
          kind: "unanswered",
          forId: 0,
        });
        expect(again.result.current.openedAt).toBe(2);
      });
    });

    it("continues the stored conversation when the hook mounts again", async () => {
      const { view, wrapper } = await setup([answerOf("It is a ballad.")]);
      await sendAndWait(view, "What is it?");
      const before = view.result.current.entries;
      await view.unmount();
      const again = await renderHook(() => useAiChatSession(context), { wrapper });
      await waitFor(() => {
        expect(again.result.current.load).toBe("ready");
      });
      expect(again.result.current.entries).toEqual(before);
      expect(again.result.current.openedAt).toBe(2);
    });

    it("sends the stored history with the new message", async () => {
      const { view, wrapper, aiAsk } = await setup([answerOf("It is a ballad."), answerOf("ok")]);
      await sendAndWait(view, "What is it?");
      await view.unmount();
      const again = await renderHook(() => useAiChatSession(context), { wrapper });
      await waitFor(() => {
        expect(again.result.current.load).toBe("ready");
      });
      await sendAndWait(again, "And the album?");
      const sent: AiAskInput | undefined = aiAsk.mock.calls[1]?.[0];
      expect(sent?.history).toEqual([
        { role: "user", text: "What is it?" },
        { role: "assistant", reply: { type: "answer", text: "It is a ballad." } },
      ]);
      expect(sent?.message).toBe("And the album?");
      // Entries keep counting after the stored ones.
      expect(again.result.current.entries.map((e) => e.id)).toEqual([0, 1, 2, 3]);
    });

    it("the first message starts a conversation and stores the user entry and the reply with their AI and model", async () => {
      const { view, aiHistory } = await setup([answerOf("It is a ballad.")]);
      await sendAndWait(view, "What is it?");
      expect(aiHistory.start).toHaveBeenCalledTimes(1);
      const stored = await aiHistory.last();
      const conversation = stored.kind === "success" ? (stored.data?.id ?? -1) : -1;
      await waitFor(() => {
        expect(aiHistory.fill).toHaveBeenCalledTimes(1);
      });
      expect(aiHistory.reserve).toHaveBeenCalledWith(
        conversation,
        { id: 0, role: "user", text: "What is it?" },
        { seq: 1, forSeq: 0 },
      );
      expect(aiHistory.fill).toHaveBeenCalledWith(
        conversation,
        { id: 1, role: "ai", kind: "answer", reply: { type: "answer", text: "It is a ballad." } },
        0,
        { provider: "claude", model: "claude-sonnet-5-5" },
      );
      // A second message goes to the same conversation.
      await sendAndWait(view, "More");
      expect(aiHistory.start).toHaveBeenCalledTimes(1);
    });

    it("stores a failed answer with no AI or model", async () => {
      const { view, aiHistory } = await setup([{ kind: "invalid" }]);
      await sendAndWait(view, "Hello");
      await waitFor(() => {
        expect(aiHistory.fill).toHaveBeenCalledTimes(1);
      });
      expect(aiHistory.fill).toHaveBeenCalledWith(
        expect.any(Number),
        { id: 1, role: "ai", kind: "invalid", forId: 0 },
        0,
        null,
      );
    });

    it("startNew starts an empty conversation and the previous one stays stored", async () => {
      const { view, aiHistory } = await setup([answerOf("one"), answerOf("two")]);
      await sendAndWait(view, "first");
      expect(view.result.current.canStartNew).toBe(true);
      await act(async () => {
        await view.result.current.startNew();
      });
      expect(view.result.current.entries).toEqual([]);
      expect(view.result.current.openedAt).toBe(0);
      expect(view.result.current.hadReply).toBe(true);
      expect(aiHistory.start).toHaveBeenCalledTimes(2);
      await sendAndWait(view, "second");
      expect(view.result.current.entries.map((e) => e.id)).toEqual([0, 1]);
      const last = await aiHistory.last();
      const stored: AiConversation | null = last.kind === "success" ? last.data : null;
      expect(stored?.entries).toHaveLength(2);
      expect(stored?.history).toHaveLength(2);
    });

    it("startNew is ignored with no entries and while an answer is on its way", async () => {
      let release: (outcome: AiAskOutcome) => void = () => undefined;
      const ctx = makeCore({
        aiAsk: () =>
          new Promise<AiAskOutcome>((resolve) => {
            release = resolve;
          }),
      });
      const wrapper = ({ children }: { children: ReactNode }) => (
        <Wrapper core={ctx.core}>{children}</Wrapper>
      );
      const view = await renderHook(() => useAiChatSession(null), { wrapper });
      await waitFor(() => {
        expect(view.result.current.load).toBe("ready");
      });
      expect(view.result.current.canStartNew).toBe(false);
      await act(async () => {
        await view.result.current.startNew();
      });
      expect(ctx.aiHistory.start).not.toHaveBeenCalled();
      await act(() => {
        view.result.current.send("hello");
      });
      await waitFor(() => {
        expect(view.result.current.pending).toBe(true);
      });
      expect(view.result.current.canStartNew).toBe(false);
      await act(async () => {
        await view.result.current.startNew();
      });
      expect(ctx.aiHistory.start).toHaveBeenCalledTimes(1);
      expect(view.result.current.entries).toHaveLength(1);
      await act(() => {
        release(answerOf("done"));
      });
      await waitFor(() => {
        expect(view.result.current.pending).toBe(false);
      });
    });

    it("retry removes the failed answer from the history", async () => {
      const { view, aiHistory } = await setup([{ kind: "invalid" }, answerOf("now it works")]);
      await sendAndWait(view, "Make me a playlist");
      await act(() => {
        view.result.current.retry(0);
      });
      await waitFor(() => {
        expect(view.result.current.pending).toBe(false);
      });
      expect(aiHistory.removeAnswers).toHaveBeenCalledWith(expect.any(Number), 0);
      const last = await aiHistory.last();
      expect(last.kind === "success" ? last.data?.entries.map((e) => e.id) : null).toEqual([0, 2]);
    });

    it("resolveAgain stores the new resolution", async () => {
      const { view, aiHistory } = await setup([playlistOutcome("Night")], true, [
        { kind: "transport_failure", cause: "network" },
        resolved(songs(2)),
      ]);
      await sendAndWait(view, "make it");
      await act(async () => {
        await view.result.current.resolveAgain(1);
      });
      expect(aiHistory.setResolution).toHaveBeenCalledWith(expect.any(Number), 1, {
        state: "resolved",
        found: songs(2),
        notFound: 0,
      });
    });

    it("the playlist id is ai-<conversation created_at>-<seq>", async () => {
      const { view, aiHistory } = await setup([playlistOutcome("Night")], true, [
        resolved(songs(2)),
      ]);
      await sendAndWait(view, "make it");
      const last = await aiHistory.last();
      const createdAt = last.kind === "success" ? (last.data?.createdAt ?? -1) : -1;
      const entry = view.result.current.entries[1];
      expect(entry?.role === "ai" && entry.kind === "playlist" ? entry.playlistId : "").toBe(
        `ai-${String(createdAt)}-1`,
      );
    });

    it("a failed write still draws the answer", async () => {
      const { view } = await setup([answerOf("It is a ballad.")], true, [], {
        reserve: () => Promise.resolve({ kind: "storage_failure", cause: "write" }),
        fill: () => Promise.resolve({ kind: "storage_failure", cause: "write" }),
      });
      await sendAndWait(view, "What is it?");
      expect(view.result.current.entries.map((e) => (e.role === "user" ? e.text : e.kind))).toEqual(
        ["What is it?", "answer"],
      );
      expect(view.result.current.hadReply).toBe(true);
    });

    it("vote marks the playlist entry and stores it once", async () => {
      const { view, aiHistory } = await setup([playlistOutcome("Night")], true, [
        resolved(songs(2)),
      ]);
      await sendAndWait(view, "make it");
      await act(() => {
        view.result.current.vote(1, { vote: "down", reason: "wrong_songs" });
      });
      expect(view.result.current.entries[1]).toMatchObject({
        kind: "playlist",
        vote: { vote: "down", reason: "wrong_songs" },
      });
      expect(aiHistory.setVote).toHaveBeenCalledTimes(1);
      expect(aiHistory.setVote).toHaveBeenCalledWith(expect.any(Number), 1, {
        vote: "down",
        reason: "wrong_songs",
      });
    });

    it("a second vote on the same entry is ignored", async () => {
      const { view, aiHistory } = await setup([playlistOutcome("Night")], true, [
        resolved(songs(2)),
      ]);
      await sendAndWait(view, "make it");
      await act(() => {
        view.result.current.vote(1, { vote: "up" });
      });
      await act(() => {
        view.result.current.vote(1, { vote: "down", reason: "other" });
      });
      expect(view.result.current.entries[1]).toMatchObject({ vote: { vote: "up" } });
      expect(aiHistory.setVote).toHaveBeenCalledTimes(1);
    });

    it("a vote on an entry that is not a playlist is ignored", async () => {
      const { view, aiHistory } = await setup([answerOf("Hi")]);
      await sendAndWait(view, "x");
      await act(() => {
        view.result.current.vote(1, { vote: "up" });
      });
      expect(view.result.current.entries[1]).toMatchObject({ kind: "answer" });
      expect(aiHistory.setVote).not.toHaveBeenCalled();
    });

    it("goes on unstored when the conversation could not be started", async () => {
      const { view } = await setup([answerOf("It is a ballad.")], true, [], {
        start: () => Promise.resolve({ kind: "storage_failure", cause: "write" }),
      });
      await sendAndWait(view, "What is it?");
      expect(view.result.current.entries).toHaveLength(2);
    });
  });
});

describe("useAiChatSession opening another conversation", () => {
  async function many(
    options: {
      hold?: boolean;
      empty?: boolean;
      resolve?: HttpOutcome<ResolveTracksResult>;
    } = {},
  ) {
    const finishers: ((outcome: AiAskOutcome) => void)[] = [];
    const queue: AiAskOutcome[] = [answerOf("answer one"), answerOf("answer two")];
    const ctx = makeCore({
      aiAsk: () =>
        options.hold === true
          ? new Promise<AiAskOutcome>((done) => {
              finishers.push(done);
            })
          : Promise.resolve(queue.shift() ?? ({ kind: "failed", cause: "network" } as const)),
      resolveTracks: () =>
        Promise.resolve(
          options.resolve ?? ({ kind: "transport_failure", cause: "network" } as const),
        ),
    });
    // Two stored conversations: the first is the older one.
    const stored: number[] = [];
    for (const [text, reply] of [
      ["first question", "first answer"],
      ["second question", "second answer"],
    ] as const) {
      const started = await ctx.aiHistory.start();
      if (started.kind !== "success") throw new Error("seed");
      stored.push(started.data.id);
      await ctx.aiHistory.append(started.data.id, { id: 0, role: "user", text }, null, null);
      await ctx.aiHistory.append(
        started.data.id,
        { id: 1, role: "ai", kind: "answer", reply: { type: "answer", text: reply } },
        0,
        null,
      );
    }
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core}>{children}</Wrapper>
    );
    // The chat opens with nothing to continue, though two conversations are stored.
    if (options.empty === true) {
      ctx.aiHistory.last.mockResolvedValueOnce({ kind: "success", data: null });
    }
    const view = await renderHook(() => useAiChatSession(null), { wrapper });
    await waitFor(() => {
      expect(view.result.current.load).toBe("ready");
    });
    const [first = -1, second = -1] = stored;
    return { ...ctx, view, finishers, first, second };
  }

  const texts = (view: Awaited<ReturnType<typeof many>>["view"]) =>
    view.result.current.entries.map((e) => (e.role === "user" ? e.text : e.kind));

  it("reads the newest conversation first, and open reads another one and continues it", async () => {
    const { view, aiHistory, aiAsk, first, second } = await many();
    expect(view.result.current.currentId).toBe(second);
    expect(texts(view)).toEqual(["second question", "answer"]);
    await act(() => {
      view.result.current.open(first);
    });
    await waitFor(() => {
      expect(view.result.current.currentId).toBe(first);
    });
    expect(aiHistory.open).toHaveBeenCalledWith(first);
    expect(view.result.current.currentId).toBe(first);
    expect(texts(view)).toEqual(["first question", "answer"]);
    expect(view.result.current.openedAt).toBe(2);
    await sendAndWait(view, "and now");
    expect(aiHistory.reserve).toHaveBeenLastCalledWith(
      first,
      { id: 2, role: "user", text: "and now" },
      { seq: 3, forSeq: 2 },
    );
    const sent: AiAskInput | undefined = aiAsk.mock.calls[0]?.[0];
    expect(sent?.history).toEqual([
      { role: "user", text: "first question" },
      { role: "assistant", reply: { type: "answer", text: "first answer" } },
    ]);
    expect(texts(view)).toEqual(["first question", "answer", "and now", "answer"]);
  });

  it("counts a read that landed, so the screen can enter the opened conversation again", async () => {
    const { view, first } = await many();
    const before = view.result.current.opening;
    await act(() => {
      view.result.current.open(first);
    });
    await waitFor(() => {
      expect(view.result.current.opening).toBe(before + 1);
    });
  });

  it("reads nothing when the conversation is already the open one", async () => {
    const { view, aiHistory, second } = await many();
    const reads = aiHistory.open.mock.calls.length + aiHistory.last.mock.calls.length;
    await act(() => {
      view.result.current.open(second);
    });
    expect(view.result.current.load).toBe("ready");
    expect(aiHistory.open.mock.calls.length + aiHistory.last.mock.calls.length).toBe(reads);
  });

  it("stores an answer on its way in its own conversation when another one is opened, and never draws it", async () => {
    const { view, aiHistory, finishers, first, second } = await many({ hold: true });
    await act(() => {
      view.result.current.send("one more");
    });
    await waitFor(() => {
      expect(finishers).toHaveLength(1);
    });
    expect(view.result.current.pending).toBe(true);
    await act(() => {
      view.result.current.open(first);
    });
    await waitFor(() => {
      expect(view.result.current.load).toBe("ready");
    });
    expect(view.result.current.pending).toBe(false);
    await act(() => {
      finishers[0]?.(answerOf("late answer"));
    });
    await waitFor(() => {
      expect(aiHistory.fill).toHaveBeenCalledTimes(1);
    });
    expect(aiHistory.fill.mock.calls[0]?.[0]).toBe(second);
    expect(texts(view)).toEqual(["first question", "answer"]);
    expect(view.result.current.pending).toBe(false);
    expect(view.result.current.currentId).toBe(first);
    // The answer is in its own conversation when it is opened again.
    await act(() => {
      view.result.current.open(second);
    });
    await waitFor(() => {
      expect(view.result.current.load).toBe("ready");
    });
    expect(texts(view)).toEqual(["second question", "answer", "one more", "answer"]);
  });

  it("sends the question and its answer to the conversation the send started when another is opened before the start lands", async () => {
    const { view, aiHistory, finishers, first } = await many({ hold: true, empty: true });
    expect(view.result.current.currentId).toBeNull();
    const real = aiHistory.start.getMockImplementation();
    let land: () => void = () => undefined;
    aiHistory.start.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          land = () => {
            if (real !== undefined) resolve(real());
          };
        }),
    );
    await act(() => {
      view.result.current.send("hi");
    });
    await act(() => {
      view.result.current.open(first);
    });
    await waitFor(() => {
      expect(view.result.current.currentId).toBe(first);
    });
    await act(async () => {
      land();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(finishers).toHaveLength(1);
    });
    await act(() => {
      finishers[0]?.(answerOf("started answer"));
    });
    await waitFor(() => {
      expect(aiHistory.fill).toHaveBeenCalledTimes(1);
    });
    const startedId = aiHistory.reserve.mock.calls[0]?.[0];
    expect(startedId).not.toBe(first);
    expect(aiHistory.fill.mock.calls[0]?.[0]).toBe(startedId);
    expect(view.result.current.currentId).toBe(first);
    expect(texts(view)).toEqual(["first question", "answer"]);
  });

  it("draws a conversation that is gone as an empty ready chat", async () => {
    const { view, aiHistory } = await many();
    aiHistory.open.mockResolvedValueOnce({ kind: "success", data: null });
    await act(() => {
      view.result.current.open(99);
    });
    await waitFor(() => {
      expect(view.result.current.load).toBe("ready");
    });
    expect(view.result.current.entries).toEqual([]);
    expect(view.result.current.currentId).toBeNull();
  });

  it("draws a failed open as failed and reload reads the same conversation again", async () => {
    const { view, aiHistory, first } = await many();
    aiHistory.open.mockResolvedValueOnce({ kind: "storage_failure", cause: "read" });
    await act(() => {
      view.result.current.open(first);
    });
    await waitFor(() => {
      expect(view.result.current.load).toBe("failed");
    });
    await act(() => {
      view.result.current.reload();
    });
    await waitFor(() => {
      expect(view.result.current.load).toBe("ready");
    });
    expect(aiHistory.open).toHaveBeenLastCalledWith(first);
    expect(view.result.current.currentId).toBe(first);
  });

  it("a failed open leaves the chat empty, so the next send never continues the conversation before it", async () => {
    const { view, aiHistory, aiAsk, first, second } = await many();
    expect(view.result.current.currentId).toBe(second);
    aiHistory.open.mockResolvedValueOnce({ kind: "storage_failure", cause: "read" });
    await act(() => {
      view.result.current.open(first);
    });
    await waitFor(() => {
      expect(view.result.current.load).toBe("failed");
    });
    expect(view.result.current.entries).toEqual([]);
    expect(view.result.current.currentId).toBeNull();
    await sendAndWait(view, "x");
    const sent: AiAskInput | undefined = aiAsk.mock.calls[0]?.[0];
    expect(sent?.history).toEqual([]);
    expect(aiHistory.reserve).toHaveBeenCalledTimes(1);
    expect(aiHistory.reserve.mock.calls[0]?.[0]).not.toBe(second);
    expect(aiHistory.reserve.mock.calls[0]?.[1]).toEqual({ id: 0, role: "user", text: "x" });
  });

  it("leave empties the chat, starts a conversation as New conversation does and disables it", async () => {
    const { view, aiHistory, second } = await many();
    expect(view.result.current.canStartNew).toBe(true);
    await act(() => {
      view.result.current.leave(second);
    });
    await waitFor(() => {
      expect(view.result.current.currentId).not.toBe(second);
    });
    expect(aiHistory.start).toHaveBeenCalledTimes(3);
    expect(view.result.current.entries).toEqual([]);
    expect(view.result.current.load).toBe("ready");
    expect(view.result.current.canStartNew).toBe(false);
  });

  it("ignores a leave for a conversation that is not the open one", async () => {
    const { view, aiHistory, first } = await many();
    await act(() => {
      view.result.current.leave(first);
    });
    expect(aiHistory.start).toHaveBeenCalledTimes(2);
    expect(texts(view)).toEqual(["second question", "answer"]);
  });

  it("stores an answer on its way in the left conversation when it is deleted, and never draws it", async () => {
    const { view, aiHistory, finishers, second } = await many({ hold: true });
    await act(() => {
      view.result.current.send("one more");
    });
    await waitFor(() => {
      expect(finishers).toHaveLength(1);
    });
    await act(() => {
      view.result.current.leave(second);
    });
    await waitFor(() => {
      expect(view.result.current.currentId).not.toBe(second);
    });
    expect(view.result.current.pending).toBe(false);
    await act(() => {
      finishers[0]?.(answerOf("late answer"));
    });
    await waitFor(() => {
      expect(aiHistory.fill).toHaveBeenCalledTimes(1);
    });
    expect(aiHistory.fill.mock.calls[0]?.[0]).toBe(second);
    expect(view.result.current.entries).toEqual([]);
    expect(view.result.current.pending).toBe(false);
  });

  it("restore reads the left conversation again, and does nothing once something was sent", async () => {
    const { view, aiHistory, second } = await many();
    await act(() => {
      view.result.current.leave(second);
    });
    await waitFor(() => {
      expect(view.result.current.currentId).not.toBe(second);
    });
    await act(() => {
      view.result.current.restore(second);
    });
    await waitFor(() => {
      expect(view.result.current.currentId).toBe(second);
    });
    expect(texts(view)).toEqual(["second question", "answer"]);

    await act(() => {
      view.result.current.leave(second);
    });
    await waitFor(() => {
      expect(view.result.current.currentId).not.toBe(second);
    });
    await sendAndWait(view, "something new");
    const reads = aiHistory.open.mock.calls.length;
    await act(() => {
      view.result.current.restore(second);
    });
    expect(aiHistory.open.mock.calls.length).toBe(reads);
    expect(texts(view)).toEqual(["something new", "answer"]);
  });

  it("lets New conversation follow the open conversation among several", async () => {
    const { view, aiHistory, first } = await many();
    await act(() => {
      view.result.current.open(first);
    });
    await waitFor(() => {
      expect(view.result.current.load).toBe("ready");
    });
    expect(view.result.current.canStartNew).toBe(true);
    await act(async () => {
      await view.result.current.startNew();
    });
    expect(aiHistory.start).toHaveBeenCalledTimes(3);
    expect(view.result.current.entries).toEqual([]);
    expect(view.result.current.canStartNew).toBe(false);
  });

  it("does not draw or store a resolve that lands after another conversation was opened", async () => {
    const finishers: ((outcome: HttpOutcome<ResolveTracksResult>) => void)[] = [];
    const ctx = makeCore({
      aiAsk: () => Promise.resolve(playlistOutcome("Night")),
      resolveTracks: () =>
        finishers.length === 0
          ? Promise.resolve({ kind: "transport_failure", cause: "network" } as const)
          : new Promise<HttpOutcome<ResolveTracksResult>>((done) => {
              finishers.push(done);
            }),
    });
    const other = await ctx.aiHistory.start();
    if (other.kind !== "success") throw new Error("seed");
    await ctx.aiHistory.append(other.data.id, { id: 0, role: "user", text: "old" }, null, null);
    await ctx.aiHistory.append(
      other.data.id,
      { id: 1, role: "ai", kind: "answer", reply: { type: "answer", text: "old answer" } },
      0,
      null,
    );
    // The newest conversation is the one the chat opens on.
    const newest = await ctx.aiHistory.start();
    if (newest.kind !== "success") throw new Error("seed");
    await ctx.aiHistory.append(newest.data.id, { id: 0, role: "user", text: "newest" }, null, null);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core}>{children}</Wrapper>
    );
    const view = await renderHook(() => useAiChatSession(null), { wrapper });
    await waitFor(() => {
      expect(view.result.current.load).toBe("ready");
    });
    await sendAndWait(view, "a playlist");
    const failed = view.result.current.entries.find(
      (e) => e.role === "ai" && e.kind === "playlist",
    );
    expect(failed).toMatchObject({ resolution: { state: "failed" } });
    // From here the next resolve is held.
    finishers.push(() => undefined);
    await act(() => {
      if (failed !== undefined) void view.result.current.resolveAgain(failed.id);
    });
    await waitFor(() => {
      expect(view.result.current.resolving).toBe(true);
    });
    await act(() => {
      view.result.current.open(other.data.id);
    });
    await waitFor(() => {
      expect(view.result.current.load).toBe("ready");
    });
    await act(() => {
      finishers[1]?.(resolved(songs(2)));
    });
    expect(ctx.aiHistory.setResolution).not.toHaveBeenCalled();
    expect(view.result.current.entries.map((e) => (e.role === "user" ? e.text : e.kind))).toEqual([
      "old",
      "answer",
    ]);
  });
});
