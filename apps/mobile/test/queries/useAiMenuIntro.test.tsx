// apps/mobile/test/queries/useAiMenuIntro.test.tsx
//
// Tests for the track menu's AI option intro hook.
//
// Tested:
// - useAiMenuIntro
//
// What is covered:
// - while the read is pending it does not animate; after it, it animates only when the flag is not stored, also while the device is offline (device data, it does not pause)
// - started: the cache turns to seen at once and the flag is written, so another hook instance and a later launch read it as seen
// - a storage failure: does not animate (the row draws still)
// - the cache: device data with no max-age, stale at once (the staleTimeFor default), nothing hardcoded in the hook
// - Not applicable: a cache time from Cache-Control, because the hook reads the device store and has no header
//
// Run with: pnpm --filter @beatly/mobile test -- useAiMenuIntro
//
// SEE: apps/mobile/src/queries/useAiMenuIntro.ts

import { AI_MENU_INTRO_KEY } from "@beatly/core";
import type { StoragePort } from "@beatly/core";
import { afterEach, describe, expect, it } from "@jest/globals";
import { onlineManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { aiMenuIntroQueryKey, useAiMenuIntro } from "../../src/queries/useAiMenuIntro.ts";
import { createTestQueryClient } from "../helpers/queryClient.ts";
import { makeCore, memoryStorage, Wrapper } from "../helpers/core.tsx";

function setup(storage: StoragePort) {
  const { core } = makeCore({ storage });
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

describe("useAiMenuIntro", () => {
  it("does not animate while the read is pending, then animates when the flag is not stored", async () => {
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
    const { result } = await renderHook(() => useAiMenuIntro(), { wrapper });
    expect(result.current.animate).toBe(false);
    await act(() => {
      release();
    });
    await waitFor(() => {
      expect(result.current.animate).toBe(true);
    });
  });

  it("does not animate when the flag is stored, also while offline", async () => {
    onlineManager.setOnline(false);
    const storage = memoryStorage({ [AI_MENU_INTRO_KEY]: "seen" });
    const { wrapper } = setup(storage);
    const { result } = await renderHook(() => useAiMenuIntro(), { wrapper });
    await waitFor(() => {
      expect(result.current.animate).toBe(false);
    });
    // The read did answer: another instance would animate only if it had answered "not seen".
    expect(await storage.get(AI_MENU_INTRO_KEY)).toBe("seen");
  });

  it("is stale at once, because device data has no max-age", async () => {
    const { wrapper, client } = setup(memoryStorage());
    const { result } = await renderHook(() => useAiMenuIntro(), { wrapper });
    await waitFor(() => {
      expect(result.current.animate).toBe(true);
    });
    expect(client.getQueryCache().find({ queryKey: aiMenuIntroQueryKey })?.isStale()).toBe(true);
  });

  it("marks the flag when started: the cache at once and the storage", async () => {
    const storage = memoryStorage();
    const { wrapper } = setup(storage);
    const first = await renderHook(() => useAiMenuIntro(), { wrapper });
    await waitFor(() => {
      expect(first.result.current.animate).toBe(true);
    });
    await act(() => {
      first.result.current.started();
    });
    expect(first.result.current.animate).toBe(false);
    await waitFor(async () => {
      expect(await storage.get(AI_MENU_INTRO_KEY)).toBe("seen");
    });
    const other = await renderHook(() => useAiMenuIntro(), { wrapper });
    expect(other.result.current.animate).toBe(false);
  });

  it("does not animate when the store cannot be read", async () => {
    const storage: StoragePort = {
      ...memoryStorage(),
      get: () => Promise.reject(new Error("unreadable")),
    };
    const { wrapper } = setup(storage);
    const { result } = await renderHook(() => useAiMenuIntro(), { wrapper });
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    });
    expect(result.current.animate).toBe(false);
  });
});
