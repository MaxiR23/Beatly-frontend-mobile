// apps/mobile/test/queries/useAiKey.test.tsx
//
// Tests for the AI key hooks.
//
// Tested:
// - useAiKeyStatus, useAiActive, useChooseAiProvider, useChooseAiModel, useAiModels, useSaveAiKey, useRemoveAiKey
//
// What is covered:
// - reading the status while the device is offline (it is device data, so it does not pause)
// - none from an empty store and the last four characters of a stored key, OutcomeError on a storage failure
// - a save writing the active status into the cache without reading the status again, pending while the provider checks and a second save ignored, nothing written when the key is invalid or cannot be verified
// - a remove writing none into the cache
// - no key in the query or the mutation cache after a save, only the last four characters
// - useAiActive: false for none, true for active
// - useChooseAiProvider: writes the status for the new AI and drops the models
// - useChooseAiModel: writes the status with the chosen model
// - useAiModels: not asked while disabled, the models of the stored key, an invalid key and no key as values, an OutcomeError when the AI cannot be reached; stale at once, because the AI sends no Beatly Cache-Control and the data has no max-age
// - Not applicable: the cache time from Cache-Control for the status, because it is read from the device store and has no header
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
import {
  useAiActive,
  useAiKeyStatus,
  useAiModels,
  useChooseAiModel,
  useChooseAiProvider,
  useRemoveAiKey,
  useSaveAiKey,
} from "../../src/queries/useAiKey.ts";
import { createTestQueryClient } from "../helpers/queryClient.ts";
import { makeCore, memoryAiKeyStore, Wrapper } from "../helpers/core.tsx";

const KEY = "sk-ant-FAKE-not-a-real-key-0000";

// A raw key stored by issue 180 reads as a Claude key using the recommended model.
const LEGACY_ACTIVE = {
  kind: "active",
  provider: "claude",
  lastFour: "0000",
  model: { id: "claude-sonnet-5-5", name: "claude-sonnet-5-5" },
  recommended: true,
} as const;
// What a save shows when the AI's list is unreadable: the recommended constant as the model.
const SAVED_ACTIVE = {
  kind: "active",
  provider: "claude",
  lastFour: "0000",
  model: { id: "claude-sonnet-5-5", name: "claude-sonnet-5-5" },
  recommended: true,
} as const;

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
      expect(result.current.data).toEqual(LEGACY_ACTIVE);
    });
    expect(result.current.isPaused).toBe(false);
  });

  it("reads none from an empty store and the last four characters of a stored key", async () => {
    const empty = setup({ store: memoryAiKeyStore().port });
    const none = await renderHook(() => useAiKeyStatus(), { wrapper: empty.wrapper });
    await waitFor(() => {
      expect(none.result.current.data).toEqual({ kind: "none", provider: "claude" });
    });
    const stored = setup({ store: memoryAiKeyStore(KEY).port });
    const active = await renderHook(() => useAiKeyStatus(), { wrapper: stored.wrapper });
    await waitFor(() => {
      expect(active.result.current.data).toEqual(LEGACY_ACTIVE);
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
      expect(result.current.status.data).toEqual({ kind: "none", provider: "claude" });
    });
    await act(async () => {
      await result.current.save.save(KEY);
    });
    expect(result.current.status.data).toEqual(SAVED_ACTIVE);
    // The status read once, and the save's own read of the chosen AI: the status is not read again.
    expect(read).toHaveBeenCalledTimes(2);
    expect(memory.key()).toBe(KEY);
    expect(result.current.save.outcome).toEqual({
      kind: "saved",
      data: SAVED_ACTIVE,
    });
    expect(client.getQueryData(["aiKey"])).toEqual({
      kind: "success",
      data: SAVED_ACTIVE,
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
      expect(result.current.status.data).toEqual(LEGACY_ACTIVE);
    });
    await act(async () => {
      await result.current.remove.mutateAsync();
    });
    expect(result.current.status.data).toEqual({ kind: "none", provider: "claude" });
    expect(memory.read()).toBeNull();
  });
});

describe("useAiActive", () => {
  it("is false with no key and true with one", async () => {
    const none = setup();
    const off = await renderHook(() => useAiActive(), { wrapper: none.wrapper });
    await waitFor(() => {
      expect(off.result.current).toBe(false);
    });
    const stored = setup({ store: memoryAiKeyStore(KEY).port });
    const on = await renderHook(() => ({ active: useAiActive(), status: useAiKeyStatus() }), {
      wrapper: stored.wrapper,
    });
    await waitFor(() => {
      expect(on.result.current.status.data?.kind).toBe("active");
    });
    expect(on.result.current.active).toBe(true);
  });
});

describe("useChooseAiProvider", () => {
  it("removes the key, writes none for the new AI into the cache and drops the models", async () => {
    const memory = memoryAiKeyStore(KEY);
    const { wrapper, client } = setup({ store: memory.port });
    client.setQueryData(["aiModels", "claude"], { kind: "no_key" });
    const { result } = await renderHook(
      () => ({ status: useAiKeyStatus(), choose: useChooseAiProvider() }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.status.data?.kind).toBe("active");
    });
    await act(async () => {
      await result.current.choose.mutateAsync("openai");
    });
    expect(result.current.status.data).toEqual({ kind: "none", provider: "openai" });
    expect(memory.read()).toBeNull();
    expect(client.getQueryData(["aiModels", "claude"])).toBeUndefined();
  });
});

describe("useChooseAiModel", () => {
  it("writes the status with the chosen model into the cache", async () => {
    const { wrapper } = setup({ store: memoryAiKeyStore(KEY).port });
    const { result } = await renderHook(
      () => ({ status: useAiKeyStatus(), choose: useChooseAiModel() }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.status.data?.kind).toBe("active");
    });
    const model = { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" };
    await act(async () => {
      await result.current.choose.mutateAsync(model);
    });
    expect(result.current.status.data).toMatchObject({ kind: "active", model });
  });
});

describe("useAiModels", () => {
  const listing = (status: number, body: unknown): HttpPort => ({
    send: () => Promise.resolve({ status, headers: {}, body: JSON.stringify(body) }),
  });
  const claudeList = {
    data: [{ id: "claude-sonnet-5-5", display_name: "Claude Sonnet 5.5", lifecycle: "active" }],
  };

  it("asks nothing while disabled", async () => {
    const send = jest.fn<HttpPort["send"]>(() => Promise.reject(new Error("unexpected")));
    const { wrapper } = setup({ store: memoryAiKeyStore(KEY).port, http: { send } });
    const { result } = await renderHook(() => useAiModels(false), { wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(send).not.toHaveBeenCalled();
  });

  it("lists the models of the stored key, and is stale at once because it has no max-age", async () => {
    const { wrapper, client } = setup({
      store: memoryAiKeyStore(KEY).port,
      http: listing(200, claudeList),
    });
    const { result } = await renderHook(() => useAiModels(true), { wrapper });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toEqual({
      kind: "success",
      data: {
        models: [{ id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" }],
        recommendedId: "claude-sonnet-5-5",
        chosenId: "claude-sonnet-5-5",
      },
    });
    // DEFAULT_MAX_AGE_SECONDS (0) from staleTimeFor: nothing is hardcoded in the hook.
    expect(
      client
        .getQueryCache()
        .find({ queryKey: ["aiModels", "claude"] })
        ?.isStale(),
    ).toBe(true);
  });

  it("returns an invalid key and no key as values, not as errors", async () => {
    const invalid = setup({ store: memoryAiKeyStore(KEY).port, http: listing(401, {}) });
    const rejected = await renderHook(() => useAiModels(true), { wrapper: invalid.wrapper });
    await waitFor(() => {
      expect(rejected.result.current.isSuccess).toBe(true);
    });
    expect(rejected.result.current.data).toEqual({ kind: "invalid" });
    const none = setup();
    const empty = await renderHook(() => useAiModels(true), { wrapper: none.wrapper });
    await waitFor(() => {
      expect(empty.result.current.isSuccess).toBe(true);
    });
    expect(empty.result.current.data).toEqual({ kind: "no_key" });
  });

  it("throws an OutcomeError when the AI cannot be reached", async () => {
    const { wrapper } = setup({ store: memoryAiKeyStore(KEY).port, http: listing(500, {}) });
    const { result } = await renderHook(() => useAiModels(true), { wrapper });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    const error = result.current.error;
    expect(error).toBeInstanceOf(OutcomeError);
    expect(error instanceof OutcomeError && error.outcome).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });
});
