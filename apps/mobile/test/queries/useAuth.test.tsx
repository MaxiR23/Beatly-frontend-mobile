// apps/mobile/test/queries/useAuth.test.tsx
//
// Tests for the sign-out mutation and the recent searches it clears, and the email query.
//
// Tested:
// - useSignOut
// - useEmail
//
// What is covered:
// - a successful sign-out clears the stored recents and drops the cached list
// - a failed sign-out keeps them
// - a failed clear does not fail the sign-out
// - a successful sign-out removes the AI key from the secure store and drops its cached status; a failed sign-out keeps it; a failed removal does not fail the sign-out and is logged without the key
// - a successful sign-out clears the in-memory unsaved AI playlists; a failed sign-out keeps them
// - the stored session's email, read again on every mount since local data carries no max-age
// - Not applicable: the cache time from Cache-Control, because a mutation has none
//
// Run with: pnpm --filter @beatly/mobile test -- useAuth
//
// SEE: apps/mobile/src/queries/useAuth.ts

import { RECENT_SEARCHES_KEY } from "@beatly/core";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { onlineManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useEmail, useSignOut } from "../../src/queries/useAuth.ts";
import { createTestQueryClient } from "../helpers/queryClient.ts";
import { recentSearchesQueryKey } from "../../src/queries/useRecentSearches.ts";
import { aiKeyQueryKey, useAiKeyStatus } from "../../src/queries/useAiKey.ts";
import { makeCore, memoryAiKeyStore, memoryStorage, Wrapper } from "../helpers/core.tsx";

const KEY = "sk-ant-FAKE-not-a-real-key-0000";

const seeded = () => memoryStorage({ [RECENT_SEARCHES_KEY]: JSON.stringify(["b", "a"]) });

function setup(storage = seeded(), aiKeyStore = memoryAiKeyStore(KEY)) {
  const ctx = makeCore({ storage, aiKeyStore: aiKeyStore.port });
  const client = createTestQueryClient();
  client.setQueryData(recentSearchesQueryKey, { kind: "success", data: ["b", "a"] });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Wrapper core={ctx.core} client={client}>
      {children}
    </Wrapper>
  );
  client.setQueryData(aiKeyQueryKey, {
    kind: "success",
    data: { kind: "active", provider: "claude", lastFour: "0000", model: null, recommended: false },
  });
  return { ctx, client, storage, aiKeyStore, wrapper };
}

afterEach(() => {
  onlineManager.setOnline(true);
});

describe("useEmail", () => {
  it("reads the stored session's email while offline", async () => {
    onlineManager.setOnline(false);
    const { wrapper } = setup();
    const { result } = await renderHook(() => useEmail(), { wrapper });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.isPaused).toBe(false);
  });
});

describe("useSignOut", () => {
  it("clears the stored recents and drops the cached list on success", async () => {
    const { client, storage, wrapper } = setup();
    const { result } = await renderHook(() => useSignOut(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(await storage.get(RECENT_SEARCHES_KEY)).toBeNull();
    expect(client.getQueryData(recentSearchesQueryKey)).toBeUndefined();
  });

  it("keeps the recents when the sign-out fails", async () => {
    const { ctx, client, storage, wrapper } = setup();
    ctx.auth.signOut.mockImplementation(() =>
      Promise.resolve({ kind: "failure", reason: "network" } as never),
    );
    const { result } = await renderHook(() => useSignOut(), { wrapper });
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync();
    });
    expect(outcome).toMatchObject({ kind: "failure" });
    expect(await storage.get(RECENT_SEARCHES_KEY)).not.toBeNull();
    expect(client.getQueryData(recentSearchesQueryKey)).toBeDefined();
  });

  it("still signs out when the clear fails", async () => {
    const storage = seeded();
    jest.spyOn(storage, "delete").mockRejectedValue(new Error("boom"));
    const { client, wrapper } = setup(storage);
    const { result } = await renderHook(() => useSignOut(), { wrapper });
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync();
    });
    expect(outcome).toEqual({ kind: "success" });
    expect(client.getQueryData(recentSearchesQueryKey)).toBeUndefined();
  });
});

describe("useSignOut and the AI key", () => {
  it("removes the AI key and drops its cached status on success", async () => {
    const { client, aiKeyStore, wrapper } = setup();
    const { result } = await renderHook(() => useSignOut(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(aiKeyStore.read()).toBeNull();
    expect(client.getQueryData(aiKeyQueryKey)).toBeUndefined();
    // The Settings status read after the sign-out is no key.
    const status = await renderHook(() => useAiKeyStatus(), { wrapper });
    await waitFor(() => {
      expect(status.result.current.data).toEqual({ kind: "none", provider: "claude" });
    });
  });

  it("keeps the AI key when the sign-out fails", async () => {
    const { ctx, client, aiKeyStore, wrapper } = setup();
    ctx.auth.signOut.mockImplementation(() =>
      Promise.resolve({ kind: "failure", reason: "network" } as never),
    );
    const { result } = await renderHook(() => useSignOut(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(aiKeyStore.read()).toBe(KEY);
    expect(client.getQueryData(aiKeyQueryKey)).toBeDefined();
  });

  it("still signs out when the AI key cannot be removed, logging it without the key", async () => {
    const aiKeyStore = memoryAiKeyStore(KEY);
    const failing = {
      ...aiKeyStore,
      port: { ...aiKeyStore.port, remove: () => Promise.reject(new Error(`down ${KEY}`)) },
    };
    const { ctx, wrapper } = setup(seeded(), failing);
    const { result } = await renderHook(() => useSignOut(), { wrapper });
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync();
    });
    expect(outcome).toEqual({ kind: "success" });
    expect(ctx.log.warn).toHaveBeenCalledWith("ai_key.write");
    expect(JSON.stringify(ctx.log.warn.mock.calls)).not.toContain(KEY);
  });
});

describe("useSignOut and the unsaved AI playlists", () => {
  const playlist = {
    id: "ai-1-2",
    title: "Night",
    cover: { family: "noche", hue: 1 },
    songs: [],
  } as const;

  it("clears the unsaved AI playlists after a successful sign out", async () => {
    const { ctx, wrapper } = setup();
    ctx.aiUnsavedPlaylists.put(playlist);
    const { result } = await renderHook(() => useSignOut(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(ctx.aiUnsavedPlaylists.get("ai-1-2")).toBeNull();
  });

  it("keeps them when the sign out fails", async () => {
    const { ctx, wrapper } = setup();
    ctx.aiUnsavedPlaylists.put(playlist);
    ctx.auth.signOut.mockImplementation(() =>
      Promise.resolve({ kind: "failure", reason: "network" } as never),
    );
    const { result } = await renderHook(() => useSignOut(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(ctx.aiUnsavedPlaylists.get("ai-1-2")).not.toBeNull();
  });
});

describe("useEmail", () => {
  it("returns the stored session's email", async () => {
    const { wrapper } = setup();
    const { result } = await renderHook(() => useEmail(), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toBe("listener@example.com");
    });
  });

  it("reads the email again on every mount, since local data carries no max-age", async () => {
    const { ctx, wrapper } = setup();
    const first = await renderHook(() => useEmail(), { wrapper });
    await waitFor(() => {
      expect(first.result.current.isFetching).toBe(false);
    });
    const second = await renderHook(() => useEmail(), { wrapper });
    await waitFor(() => {
      expect(second.result.current.isFetching).toBe(false);
    });
    expect(ctx.auth.getEmail).toHaveBeenCalledTimes(2);
  });
});
