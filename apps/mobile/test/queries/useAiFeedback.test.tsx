// apps/mobile/test/queries/useAiFeedback.test.tsx
//
// Tests for the Early Beta feedback hooks.
//
// Tested:
// - useSendAiFeedback
// - useSessionFeedbackDue
//
// What is covered:
// - send calls the service once with the input and nothing reaches the caller, also when the service answers a failure or a transport failure
// - isDue true with nothing stored, false after markShown the same day, false when the device storage fails (the sheet is optional)
// - no feedback in the query cache or the mutation cache
// - Not applicable: the cache time from Cache-Control, because nothing is read from the API
//
// Run with: pnpm --filter @beatly/mobile test -- useAiFeedback
//
// SEE: apps/mobile/src/queries/useAiFeedback.ts

import type { AiFeedbackInput, StoragePort } from "@beatly/core";
import { describe, expect, it } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useSendAiFeedback, useSessionFeedbackDue } from "../../src/queries/useAiFeedback.ts";
import { createTestQueryClient } from "../helpers/queryClient.ts";
import { makeCore, memoryStorage, Wrapper } from "../helpers/core.tsx";

const input: AiFeedbackInput = {
  kind: "playlist",
  vote: "up",
  provider: "claude",
  model: "claude-sonnet-5-5",
  prompt: "rap",
};

function setup(options: Parameters<typeof makeCore>[0] = {}) {
  const ctx = makeCore(options);
  const client = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Wrapper core={ctx.core} client={client}>
      {children}
    </Wrapper>
  );
  return { ...ctx, client, wrapper };
}

describe("useSendAiFeedback", () => {
  it("sends once and keeps nothing in the caches", async () => {
    const { wrapper, sendFeedback, client } = setup();
    const { result } = await renderHook(() => useSendAiFeedback(), { wrapper });
    await act(() => {
      result.current.send(input);
    });
    expect(sendFeedback).toHaveBeenCalledTimes(1);
    expect(sendFeedback).toHaveBeenCalledWith(input);
    expect(client.getQueryCache().getAll()).toHaveLength(0);
    expect(client.getMutationCache().getAll()).toHaveLength(0);
  });

  it.each([
    ["an api failure", { kind: "api_failure", reason: "rate_limited" } as const],
    ["a transport failure", { kind: "transport_failure", cause: "network" } as const],
  ])("drops %s: nothing reaches the caller", async (_name, outcome) => {
    const { wrapper, sendFeedback } = setup({ sendFeedback: () => Promise.resolve(outcome) });
    const { result } = await renderHook(() => useSendAiFeedback(), { wrapper });
    await act(() => {
      result.current.send(input);
    });
    expect(sendFeedback).toHaveBeenCalledTimes(1);
  });
});

describe("useSessionFeedbackDue", () => {
  it("is due with nothing stored and not after it was marked shown", async () => {
    const { wrapper } = setup();
    const { result } = await renderHook(() => useSessionFeedbackDue(), { wrapper });
    expect(await result.current.isDue()).toBe(true);
    await act(async () => {
      result.current.markShown();
      await Promise.resolve();
    });
    expect(await result.current.isDue()).toBe(false);
  });

  it("is not due when the device storage fails", async () => {
    const base = memoryStorage();
    const failing: StoragePort = { ...base, get: () => Promise.reject(new Error("disk")) };
    const { wrapper } = setup({ storage: failing });
    const { result } = await renderHook(() => useSessionFeedbackDue(), { wrapper });
    expect(await result.current.isDue()).toBe(false);
  });
});
