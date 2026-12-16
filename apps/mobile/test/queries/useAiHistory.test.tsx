// apps/mobile/test/queries/useAiHistory.test.tsx
//
// Tests for the AI history query hook and its mutation.
//
// Tested:
// - useAiHistoryUsage, useClearAiHistory, useAiConversations, usePinAiConversations, useUnpinAiConversations, useRemoveAiConversations, useRenameAiConversation
//
// What is covered:
// - reading while the device is offline (it is device data, so it does not pause), with data and with an empty history
// - OutcomeError carrying the storage failure when the read fails
// - deleting the history invalidates the usage, which reads zero afterwards; a failed delete rejects with OutcomeError
// - the list of conversations: read while offline, an empty list as a value, an OutcomeError carrying the storage failure, stale at once (a second mount reads again)
// - each write (pin, unpin, remove, rename) writes through core and the list and the usage read again; each rejects with an OutcomeError when the write fails and still invalidates; a title over the limit rejects with an InvalidTitleError; a delete lowers the usage's count; Delete history drops the cached list
// - Not applicable: the cache time from Cache-Control, because the hook reads the device and has no header
//
// Run with: pnpm --filter @beatly/mobile test -- useAiHistory
//
// SEE: apps/mobile/src/queries/useAiHistory.ts

import type { AiHistoryService } from "@beatly/core";
import { afterEach, describe, expect, it } from "@jest/globals";
import { onlineManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { OutcomeError } from "../../src/queries/outcomeError.ts";
import {
  aiConversationsQueryKey,
  InvalidTitleError,
  useAiConversations,
  useAiHistoryUsage,
  useClearAiHistory,
  usePinAiConversations,
  useRemoveAiConversations,
  useRenameAiConversation,
  useUnpinAiConversations,
} from "../../src/queries/useAiHistory.ts";
import { createTestQueryClient } from "../helpers/queryClient.ts";
import { makeCore, Wrapper } from "../helpers/core.tsx";

function setup(aiHistory: Partial<AiHistoryService> = {}) {
  const ctx = makeCore({ aiHistory });
  const client = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Wrapper core={ctx.core} client={client}>
      {children}
    </Wrapper>
  );
  return { ctx, client, wrapper };
}

// Two stored conversations with a message each; returns their ids.
async function seed(ctx: ReturnType<typeof makeCore>) {
  const ids: number[] = [];
  for (const text of ["first", "second"]) {
    const started = await ctx.aiHistory.start();
    if (started.kind !== "success") throw new Error("seed");
    ids.push(started.data.id);
    await ctx.aiHistory.append(started.data.id, { id: 0, role: "user", text }, null, null);
  }
  return ids;
}

afterEach(() => {
  onlineManager.setOnline(true);
});

describe("useAiHistoryUsage", () => {
  it("reads the usage while offline", async () => {
    onlineManager.setOnline(false);
    const { wrapper } = setup({
      usage: () => Promise.resolve({ kind: "success", data: { conversations: 12, bytes: 348160 } }),
    });
    const { result } = await renderHook(() => useAiHistoryUsage(), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual({ conversations: 12, bytes: 348160 });
    });
    expect(result.current.isPaused).toBe(false);
  });

  it("reads zero conversations for an empty history", async () => {
    const { wrapper } = setup();
    const { result } = await renderHook(() => useAiHistoryUsage(), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual({ conversations: 0, bytes: 0 });
    });
  });

  it("throws an OutcomeError carrying the storage failure", async () => {
    const { wrapper } = setup({
      usage: () => Promise.resolve({ kind: "storage_failure", cause: "read" }),
    });
    const { result } = await renderHook(() => useAiHistoryUsage(), { wrapper });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    const error = result.current.error;
    expect(error).toBeInstanceOf(OutcomeError);
    expect(error instanceof OutcomeError && error.outcome).toEqual({
      kind: "storage_failure",
      cause: "read",
    });
  });
});

describe("useClearAiHistory", () => {
  it("clears the history and the usage reads zero afterwards", async () => {
    const { ctx, wrapper } = setup();
    await ctx.aiHistory.start();
    await ctx.aiHistory.append(1, { id: 0, role: "user", text: "hi" }, null, null);
    const { result } = await renderHook(
      () => ({ usage: useAiHistoryUsage(), clear: useClearAiHistory() }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.usage.data?.conversations).toBe(1);
    });
    await act(async () => {
      await result.current.clear.mutateAsync();
    });
    await waitFor(() => {
      expect(result.current.usage.data?.conversations).toBe(0);
    });
    expect(ctx.aiHistory.clear).toHaveBeenCalledTimes(1);
  });

  it("rejects with an OutcomeError when the clear fails", async () => {
    const { wrapper } = setup({
      clear: () => Promise.resolve({ kind: "storage_failure", cause: "write" }),
    });
    const { result } = await renderHook(() => useClearAiHistory(), { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync()).rejects.toBeInstanceOf(OutcomeError);
    });
  });
});

describe("useAiConversations", () => {
  it("reads the conversations while offline", async () => {
    onlineManager.setOnline(false);
    const { ctx, wrapper } = setup();
    await seed(ctx);
    const { result } = await renderHook(() => useAiConversations(), { wrapper });
    await waitFor(() => {
      expect(result.current.data?.map((item) => item.title)).toEqual(["second", "first"]);
    });
    expect(result.current.isPaused).toBe(false);
  });

  it("reads an empty list for no conversations as a value, not an error", async () => {
    const { wrapper } = setup();
    const { result } = await renderHook(() => useAiConversations(), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual([]);
    });
    expect(result.current.isError).toBe(false);
  });

  it("throws an OutcomeError carrying the storage failure", async () => {
    const { wrapper } = setup({
      list: () => Promise.resolve({ kind: "storage_failure", cause: "read" }),
    });
    const { result } = await renderHook(() => useAiConversations(), { wrapper });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    const error = result.current.error;
    expect(error instanceof OutcomeError && error.outcome).toEqual({
      kind: "storage_failure",
      cause: "read",
    });
  });

  it("is stale at once, so a second mount reads the list again", async () => {
    const { ctx, wrapper } = setup();
    const first = await renderHook(() => useAiConversations(), { wrapper });
    await waitFor(() => {
      expect(first.result.current.isSuccess).toBe(true);
    });
    expect(ctx.aiHistory.list).toHaveBeenCalledTimes(1);
    await renderHook(() => useAiConversations(), { wrapper });
    await waitFor(() => {
      expect(ctx.aiHistory.list).toHaveBeenCalledTimes(2);
    });
  });
});

describe("the conversation writes", () => {
  const observers = () => ({
    list: useAiConversations(),
    usage: useAiHistoryUsage(),
    pin: usePinAiConversations(),
    unpin: useUnpinAiConversations(),
    remove: useRemoveAiConversations(),
    rename: useRenameAiConversation(),
  });

  it("pin writes through core and the list and the usage read again", async () => {
    const { ctx, wrapper } = setup();
    const [first = -1] = await seed(ctx);
    const { result } = await renderHook(observers, { wrapper });
    await waitFor(() => {
      expect(result.current.list.data).toHaveLength(2);
    });
    const lists = ctx.aiHistory.list.mock.calls.length;
    const usages = ctx.aiHistory.usage.mock.calls.length;
    await act(async () => {
      await result.current.pin.mutateAsync([first]);
    });
    expect(ctx.aiHistory.pin).toHaveBeenCalledWith([first]);
    await waitFor(() => {
      expect(result.current.list.data?.map((item) => item.pinned)).toEqual([true, false]);
    });
    expect(ctx.aiHistory.list.mock.calls.length).toBeGreaterThan(lists);
    expect(ctx.aiHistory.usage.mock.calls.length).toBeGreaterThan(usages);
  });

  it("unpin writes through core and the list reads again", async () => {
    const { ctx, wrapper } = setup();
    const [first = -1] = await seed(ctx);
    await ctx.aiHistory.pin([first]);
    const { result } = await renderHook(observers, { wrapper });
    await waitFor(() => {
      expect(result.current.list.data?.[0]?.pinned).toBe(true);
    });
    const usages = ctx.aiHistory.usage.mock.calls.length;
    await act(async () => {
      await result.current.unpin.mutateAsync([first]);
    });
    expect(ctx.aiHistory.unpin).toHaveBeenCalledWith([first]);
    await waitFor(() => {
      expect(result.current.list.data?.every((item) => !item.pinned)).toBe(true);
    });
    expect(ctx.aiHistory.usage.mock.calls.length).toBeGreaterThan(usages);
  });

  it("remove deletes, the list reads again and the usage counts one conversation fewer", async () => {
    const { ctx, wrapper } = setup();
    const [first = -1] = await seed(ctx);
    const { result } = await renderHook(observers, { wrapper });
    await waitFor(() => {
      expect(result.current.usage.data?.conversations).toBe(2);
    });
    await act(async () => {
      await result.current.remove.mutateAsync([first]);
    });
    expect(ctx.aiHistory.remove).toHaveBeenCalledWith([first]);
    await waitFor(() => {
      expect(result.current.usage.data?.conversations).toBe(1);
    });
    expect(result.current.list.data?.map((item) => item.title)).toEqual(["second"]);
  });

  it("rename stores the name and the list reads it", async () => {
    const { ctx, wrapper } = setup();
    const [first = -1] = await seed(ctx);
    const { result } = await renderHook(observers, { wrapper });
    await waitFor(() => {
      expect(result.current.list.data).toHaveLength(2);
    });
    await act(async () => {
      await result.current.rename.mutateAsync({ id: first, title: "  My name " });
    });
    expect(ctx.aiHistory.rename).toHaveBeenCalledWith(first, "  My name ");
    await waitFor(() => {
      expect(result.current.list.data?.map((item) => item.title)).toContain("My name");
    });
  });

  it("rejects an invalid title with an InvalidTitleError", async () => {
    const { ctx, wrapper } = setup();
    const [first = -1] = await seed(ctx);
    const { result } = await renderHook(observers, { wrapper });
    await act(async () => {
      await expect(
        result.current.rename.mutateAsync({ id: first, title: "x".repeat(81) }),
      ).rejects.toBeInstanceOf(InvalidTitleError);
    });
  });

  it.each([
    ["pin", "pin"],
    ["unpin", "unpin"],
    ["remove", "remove"],
  ] as const)(
    "%s rejects with an OutcomeError when the write fails, and still invalidates",
    async (_name, method) => {
      const { ctx, wrapper } = setup({
        [method]: () => Promise.resolve({ kind: "storage_failure", cause: "write" }),
      });
      await seed(ctx);
      const { result } = await renderHook(observers, { wrapper });
      await waitFor(() => {
        expect(result.current.list.isSuccess).toBe(true);
      });
      const lists = ctx.aiHistory.list.mock.calls.length;
      await act(async () => {
        await expect(result.current[method].mutateAsync([1])).rejects.toBeInstanceOf(OutcomeError);
      });
      await waitFor(() => {
        expect(ctx.aiHistory.list.mock.calls.length).toBeGreaterThan(lists);
      });
    },
  );

  it("rename rejects with an OutcomeError when the write fails, and still invalidates", async () => {
    const { ctx, wrapper } = setup({
      rename: () => Promise.resolve({ kind: "storage_failure", cause: "write" }),
    });
    await seed(ctx);
    const { result } = await renderHook(observers, { wrapper });
    await waitFor(() => {
      expect(result.current.list.isSuccess).toBe(true);
    });
    const lists = ctx.aiHistory.list.mock.calls.length;
    await act(async () => {
      await expect(result.current.rename.mutateAsync({ id: 1, title: "x" })).rejects.toBeInstanceOf(
        OutcomeError,
      );
    });
    await waitFor(() => {
      expect(ctx.aiHistory.list.mock.calls.length).toBeGreaterThan(lists);
    });
  });

  it("Delete history drops the cached list", async () => {
    const { ctx, client, wrapper } = setup();
    await seed(ctx);
    const { result } = await renderHook(
      () => ({ list: useAiConversations(), clear: useClearAiHistory() }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.list.data).toHaveLength(2);
    });
    expect(client.getQueryData(aiConversationsQueryKey)).toBeDefined();
    await act(async () => {
      await result.current.clear.mutateAsync();
    });
    await waitFor(() => {
      expect(result.current.list.data ?? []).toEqual([]);
    });
  });
});
