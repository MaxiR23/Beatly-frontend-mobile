// apps/mobile/test/queries/useAiCoverSeen.test.tsx
//
// Tests for the AI cover animation hook.
//
// Tested:
// - useAiCoverAnimation
//
// What is covered:
// - a saved header and an unsaved card, each read from its own place: storage for the saved one, core's in-memory store for the unsaved one, which writes nothing to storage and reads an id no longer in the store as seen
// - while the read is pending: not ready and not animating; after it: animating only for an id not seen, and not for a seen one
// - reading while the device is offline (it is device data, so it does not pause)
// - entered: the cache turns to seen at once and the id is written to the storage under its place only, so another hook instance and a later launch read it as seen
// - no id: nothing is read and nothing is written
// - a storage failure: ready, not animating (the cover draws still)
// - the cache: device data with no max-age, stale at once (the staleTimeFor default), nothing hardcoded in the hook
// - Not applicable: a cache time from Cache-Control, because the hook reads the device store and has no header
//
// Run with: pnpm --filter @beatly/mobile test -- useAiCoverSeen
//
// SEE: apps/mobile/src/queries/useAiCoverSeen.ts

import { AI_COVERS_SEEN_KEY } from "@beatly/core";
import type { AiUnsavedPlaylists, StoragePort } from "@beatly/core";
import { createAiUnsavedPlaylists } from "@beatly/core";
import { afterEach, describe, expect, it } from "@jest/globals";
import { onlineManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { aiCoverSeenQueryKey, useAiCoverAnimation } from "../../src/queries/useAiCoverSeen.ts";
import { createTestQueryClient } from "../helpers/queryClient.ts";
import { makeCore, memoryStorage, Wrapper } from "../helpers/core.tsx";

function setup(storage: StoragePort, aiUnsavedPlaylists?: AiUnsavedPlaylists) {
  const { core } = makeCore({ storage, ...(aiUnsavedPlaylists ? { aiUnsavedPlaylists } : {}) });
  const client = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Wrapper core={core} client={client}>
      {children}
    </Wrapper>
  );
  return { wrapper, client };
}

const saved = (id: string) => ({ kind: "saved", id }) as const;
const unsavedTarget = (id: string) => ({ kind: "unsaved", id }) as const;
const unsavedPlaylist = (id: string) =>
  ({
    id,
    title: "Night drive",
    cover: { family: "noche", hue: 5 },
    songs: [],
  }) as const;

afterEach(() => {
  onlineManager.setOnline(true);
});

describe("useAiCoverAnimation", () => {
  it("is not ready and not animating while the read is pending, then animates an unseen id", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const base = memoryStorage();
    const { wrapper } = setup({
      ...base,
      get: async (key) => {
        await gate;
        return base.get(key);
      },
    });
    const { result } = await renderHook(() => useAiCoverAnimation(saved("p1"), "header"), {
      wrapper,
    });
    expect(result.current).toMatchObject({ ready: false, animate: false });
    await act(() => {
      release();
    });
    await waitFor(() => {
      expect(result.current.ready).toBe(true);
    });
    expect(result.current.animate).toBe(true);
  });

  it("does not animate a seen id, also while offline", async () => {
    onlineManager.setOnline(false);
    const { wrapper } = setup(memoryStorage({ [AI_COVERS_SEEN_KEY]: JSON.stringify(["p1"]) }));
    const { result } = await renderHook(() => useAiCoverAnimation(saved("p1"), "header"), {
      wrapper,
    });
    await waitFor(() => {
      expect(result.current.ready).toBe(true);
    });
    expect(result.current.animate).toBe(false);
  });

  it("is stale at once, because device data has no max-age", async () => {
    const { wrapper, client } = setup(memoryStorage());
    const { result } = await renderHook(() => useAiCoverAnimation(saved("p1"), "header"), {
      wrapper,
    });
    await waitFor(() => {
      expect(result.current.ready).toBe(true);
    });
    expect(
      client
        .getQueryCache()
        .find({ queryKey: aiCoverSeenQueryKey(saved("p1"), "header") })
        ?.isStale(),
    ).toBe(true);
  });

  it("marks the id seen when it entered: the cache at once and the storage", async () => {
    const storage = memoryStorage();
    const { wrapper } = setup(storage);
    const first = await renderHook(() => useAiCoverAnimation(saved("p1"), "header"), { wrapper });
    await waitFor(() => {
      expect(first.result.current.animate).toBe(true);
    });
    await act(() => {
      first.result.current.entered();
    });
    expect(first.result.current.animate).toBe(false);
    await waitFor(async () => {
      expect(await storage.get(AI_COVERS_SEEN_KEY)).toBe(
        JSON.stringify({ v: 2, card: [], header: ["p1"] }),
      );
    });
    const other = await renderHook(() => useAiCoverAnimation(saved("p2"), "header"), { wrapper });
    await waitFor(() => {
      expect(other.result.current.animate).toBe(true);
    });
  });

  it("reads nothing and writes nothing without an id", async () => {
    const storage = memoryStorage();
    const { wrapper } = setup(storage);
    const { result } = await renderHook(() => useAiCoverAnimation(null, "header"), { wrapper });
    await act(() => {
      result.current.entered();
    });
    expect(result.current).toMatchObject({ ready: false, animate: false });
    expect(await storage.get(AI_COVERS_SEEN_KEY)).toBeNull();
  });

  it("is ready and does not animate when the store cannot be read", async () => {
    const storage: StoragePort = {
      ...memoryStorage(),
      get: () => Promise.reject(new Error("unreadable")),
    };
    const { wrapper } = setup(storage);
    const { result } = await renderHook(() => useAiCoverAnimation(saved("p1"), "header"), {
      wrapper,
    });
    await waitFor(() => {
      expect(result.current.ready).toBe(true);
    });
    expect(result.current.animate).toBe(false);
  });

  it("animates an unsaved card not seen and marks it in the store, writing nothing to storage", async () => {
    const storage = memoryStorage();
    const store = createAiUnsavedPlaylists();
    store.put(unsavedPlaylist("ai-1-1"));
    const { wrapper } = setup(storage, store);
    const { result } = await renderHook(
      () => useAiCoverAnimation(unsavedTarget("ai-1-1"), "card"),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.animate).toBe(true);
    });
    await act(() => {
      result.current.entered();
    });
    expect(result.current.animate).toBe(false);
    expect(store.get("ai-1-1")?.seen).toEqual({ card: true, header: false });
    expect(await storage.get(AI_COVERS_SEEN_KEY)).toBeNull();
  });

  it("reads an unsaved header on its own place, apart from the card", async () => {
    const store = createAiUnsavedPlaylists();
    store.put(unsavedPlaylist("ai-1-1"));
    store.markSeen("ai-1-1", "card");
    const { wrapper } = setup(memoryStorage(), store);
    const { result } = await renderHook(
      () => useAiCoverAnimation(unsavedTarget("ai-1-1"), "header"),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.ready).toBe(true);
    });
    expect(result.current.animate).toBe(true);
  });

  it("draws an unsaved id no longer in the store still", async () => {
    const { wrapper } = setup(memoryStorage(), createAiUnsavedPlaylists());
    const { result } = await renderHook(
      () => useAiCoverAnimation(unsavedTarget("gone"), "header"),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.ready).toBe(true);
    });
    expect(result.current.animate).toBe(false);
  });

  it("reads a saved id in its own place only", async () => {
    const { wrapper } = setup(
      memoryStorage({ [AI_COVERS_SEEN_KEY]: JSON.stringify({ v: 2, card: [], header: ["p1"] }) }),
    );
    const { result } = await renderHook(() => useAiCoverAnimation(saved("p1"), "card"), {
      wrapper,
    });
    await waitFor(() => {
      expect(result.current.ready).toBe(true);
    });
    expect(result.current.animate).toBe(true);
  });
});
