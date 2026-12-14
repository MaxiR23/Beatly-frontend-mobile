// apps/mobile/test/queries/useAiKey.test.tsx
//
// Tests for the AI key hooks.
//
// Tested:
// - useAiKeyStatus, useSaveAiKey, useRemoveAiKey
//
// What is covered:
// - reading the status while the device is offline (it is device data, so it does not pause)
// - none from an empty store and the last four characters of a stored key, OutcomeError on a storage failure
// - a save writing the active status into the cache without reading the store again, pending while the provider checks and a second save ignored, nothing written when the key is invalid or cannot be verified
// - a remove writing none into the cache
// - no key in the query or the mutation cache after a save, only the last four characters
// - Not applicable: the cache time from Cache-Control, because the status is read from the device store and has no header
//
// Run with: pnpm --filter @beatly/mobile test -- useAiKey
//
// SEE: apps/mobile/src/queries/useAiKey.ts

import type { AiKeyStorePort, HttpPort } from "@beatly/core";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { onlineManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { OutcomeError } from "../../src/queries/outcomeError.ts";
import { useAiKeyStatus, useRemoveAiKey, useSaveAiKey } from "../../src/queries/useAiKey.ts";
import { createTestQueryClient } from "../helpers/queryClient.ts";
import { makeCore, memoryAiKeyStore, Wrapper } from "../helpers/core.tsx";

const KEY = "sk-ant-FAKE-not-a-real-key-0000";

const answering = (status: number): HttpPort => ({
  send: () => Promise.resolve({ status, headers: {}, body: "{}" }),
});

function setup(options: { store?: AiKeyStorePort; http?: HttpPort } = {}) {
  const { core } = makeCore({
    ...(options.store !== undefined ? { aiKeyStore: options.store } : {}),
    ...(options.http !== undefined ? { aiKeyHttp: options.http } : {}),
  });
  const client = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Wrapper core={core} client={client}>
      {children}
    </Wrapper>
  );
  return { wrapper, client };
}

afterEach(() => {
  onlineManager.setOnline(true);
});

describe("useAiKeyStatus", () => {
  it("reads the status while offline", async () => {
    onlineManager.setOnline(false);
    const { wrapper } = setup({ store: memoryAiKeyStore(KEY).port });
    const { result } = await renderHook(() => useAiKeyStatus(), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual({ kind: "active", lastFour: "0000" });
    });
    expect(result.current.isPaused).toBe(false);
  });

  it("reads none from an empty store and the last four characters of a stored key", async () => {
    const empty = setup({ store: memoryAiKeyStore().port });
    const none = await renderHook(() => useAiKeyStatus(), { wrapper: empty.wrapper });
    await waitFor(() => {
      expect(none.result.current.data).toEqual({ kind: "none" });
    });
    const stored = setup({ store: memoryAiKeyStore(KEY).port });
    const active = await renderHook(() => useAiKeyStatus(), { wrapper: stored.wrapper });
    await waitFor(() => {
      expect(active.result.current.data).toEqual({ kind: "active", lastFour: "0000" });
    });
  });

  it("throws an OutcomeError carrying the storage failure when the store cannot be read", async () => {
    const store: AiKeyStorePort = {
      ...memoryAiKeyStore().port,
      read: () => Promise.reject(new Error("unreadable")),
    };
    const { wrapper } = setup({ store });
    const { result } = await renderHook(() => useAiKeyStatus(), { wrapper });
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

describe("useSaveAiKey", () => {
  it("writes the active status into the cache after a save without reading the store again", async () => {
    const memory = memoryAiKeyStore();
    const read = jest.fn(() => memory.port.read());
    const { wrapper, client } = setup({ store: { ...memory.port, read }, http: answering(200) });
    const { result } = await renderHook(
      () => ({ status: useAiKeyStatus(), save: useSaveAiKey() }),
      {
        wrapper,
      },
    );
    await waitFor(() => {
      expect(result.current.status.data).toEqual({ kind: "none" });
    });
    await act(async () => {
      await result.current.save.save(KEY);
    });
    expect(result.current.status.data).toEqual({ kind: "active", lastFour: "0000" });
    expect(read).toHaveBeenCalledTimes(1);
    expect(memory.read()).toBe(KEY);
    expect(result.current.save.outcome).toEqual({
      kind: "saved",
      data: { kind: "active", lastFour: "0000" },
    });
    expect(client.getQueryData(["aiKey"])).toEqual({
      kind: "success",
      data: { kind: "active", lastFour: "0000" },
    });
  });

  it("reports pending while the provider is checking the key and ignores a second save meanwhile", async () => {
    let answer: () => void = () => undefined;
    const send = jest.fn<HttpPort["send"]>(
      () =>
        new Promise((resolve) => {
          answer = () => {
            resolve({ status: 200, headers: {}, body: "{}" });
          };
        }),
    );
    const { wrapper } = setup({ http: { send } });
    const { result } = await renderHook(() => useSaveAiKey(), { wrapper });
    let first: Promise<unknown> = Promise.resolve();
    let second: unknown;
    await act(async () => {
      first = result.current.save(KEY);
      second = await result.current.save(KEY);
    });
    expect(second).toBeNull();
    expect(result.current.pending).toBe(true);
    await act(async () => {
      answer();
      await first;
    });
    expect(result.current.pending).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["invalid", 401],
    ["could_not_verify", 503],
  ] as const)(
    "writes no key and no status into the cache when the key is %s",
    async (kind, status) => {
      const memory = memoryAiKeyStore();
      const { wrapper, client } = setup({ store: memory.port, http: answering(status) });
      const { result } = await renderHook(() => useSaveAiKey(), { wrapper });
      await act(async () => {
        await result.current.save(KEY);
      });
      expect(result.current.outcome).toEqual({ kind });
      expect(result.current.submittedAt).toEqual(expect.any(Number));
      expect(memory.read()).toBeNull();
      expect(client.getQueryData(["aiKey"])).toBeUndefined();
    },
  );

  it("keeps no key in the query or the mutation cache after a save, only the last four characters", async () => {
    const { wrapper, client } = setup({ http: answering(200) });
    const { result } = await renderHook(() => useSaveAiKey(), { wrapper });
    await act(async () => {
      await result.current.save(KEY);
    });
    const queries = JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((q) => q.state),
    );
    const mutations = JSON.stringify(client.getMutationCache().getAll());
    for (const dump of [queries, mutations]) {
      expect(dump).not.toContain(KEY);
      expect(dump).not.toContain("FAKE-not-a-real-key");
    }
    expect(queries).toContain("0000");
  });
});

describe("useRemoveAiKey", () => {
  it("writes none into the cache after a remove", async () => {
    const memory = memoryAiKeyStore(KEY);
    const { wrapper } = setup({ store: memory.port });
    const { result } = await renderHook(
      () => ({ status: useAiKeyStatus(), remove: useRemoveAiKey() }),
      {
        wrapper,
      },
    );
    await waitFor(() => {
      expect(result.current.status.data).toEqual({ kind: "active", lastFour: "0000" });
    });
    await act(async () => {
      await result.current.remove.mutateAsync();
    });
    expect(result.current.status.data).toEqual({ kind: "none" });
    expect(memory.read()).toBeNull();
  });
});
