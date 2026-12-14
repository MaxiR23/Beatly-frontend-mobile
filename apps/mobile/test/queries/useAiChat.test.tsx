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
// - retry resending the same message without drawing it twice and dropping the failed entry
// - a blank message and a message sent while another is pending ignored
// - no message, reply or key in the query cache or the mutation cache (the chat never goes through TanStack Query)
// - Not applicable: the cache time from Cache-Control, because nothing of the chat is cached and no Beatly route is read
//
// Run with: pnpm --filter @beatly/mobile test -- useAiChat
//
// SEE: apps/mobile/src/queries/useAiChat.ts

import type { AiAskInput, AiAskOutcome } from "@beatly/core";
import { describe, expect, it } from "@jest/globals";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useAiChatSession } from "../../src/queries/useAiChat.ts";
import { createTestQueryClient } from "../helpers/queryClient.ts";
import { makeCore, Wrapper } from "../helpers/core.tsx";
import {
  answerOf,
  FAKE_KEY,
  playlistOutcome,
  refusalOutcome,
} from "../screens/aiChat/aiChatHelpers.tsx";

const context = { title: "Blue Song", artist: "Ann, Bo", album: "Blue Album" };

async function setup(outcomes: readonly AiAskOutcome[], withContext = true) {
  const queue = [...outcomes];
  const ctx = makeCore({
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
});
