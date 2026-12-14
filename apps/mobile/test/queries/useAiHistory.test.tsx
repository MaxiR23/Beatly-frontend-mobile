// apps/mobile/test/queries/useAiHistory.test.tsx
//
// Tests for the AI history query hook and its mutation.
//
// Tested:
// - useAiHistoryUsage, useClearAiHistory
//
// What is covered:
// - reading while the device is offline (it is device data, so it does not pause), with data and with an empty history
// - OutcomeError carrying the storage failure when the read fails
// - deleting the history invalidates the usage, which reads zero afterwards; a failed delete rejects with OutcomeError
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
import { useAiHistoryUsage, useClearAiHistory } from "../../src/queries/useAiHistory.ts";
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
  return { ctx, wrapper };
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
