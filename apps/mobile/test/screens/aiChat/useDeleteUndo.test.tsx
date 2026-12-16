// apps/mobile/test/screens/aiChat/useDeleteUndo.test.tsx
//
// Tests for the one owner of the 4 second undo of a delete.
//
// Tested:
// - useDeleteUndo
//
// What is covered:
// - start hides the batch at once and removes it, once, when motion.aiHistory.undo ends (not before, not again later)
// - undo empties the batch and removes nothing, also after the window and after unmount
// - the chat closing (unmount) during the window removes the batch once
// - the app going to the background removes it once; inactive removes nothing and undo still works after it
// - a second delete during the window removes the first batch at once and starts a new batch with its own timer
// - a remove that fails calls onFailed with its batch (ids and the open conversation)
// - two batches committed with the first remove held: the first failing gives onFailed with the first batch and releases only its ids
// - a remove that fails after unmount does not call onFailed
// - a committed batch stays hidden (hiddenIds) until its remove has settled, and comes back when it fails
//
// Run with: pnpm --filter @beatly/mobile test -- useDeleteUndo
//
// SEE: apps/mobile/src/screens/aiChat/useDeleteUndo.ts

import type { AiHistoryService } from "@beatly/core";
import { motion } from "@beatly/ui";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import type { ReactNode } from "react";

import { useDeleteUndo } from "../../../src/screens/aiChat/useDeleteUndo.ts";
import { createTestQueryClient } from "../../helpers/queryClient.ts";
import { makeCore, Wrapper } from "../../helpers/core.tsx";

let listener: (state: AppStateStatus) => void = () => undefined;

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    listener = handler;
    return { remove: jest.fn() };
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function setup(remove?: AiHistoryService["remove"]) {
  const ctx = makeCore({ aiHistory: remove === undefined ? {} : { remove } });
  const onFailed = jest.fn();
  const client = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Wrapper core={ctx.core} client={client}>
      {children}
    </Wrapper>
  );
  const view = await renderHook(() => useDeleteUndo({ onFailed }), { wrapper });
  return { ...ctx, onFailed, view };
}

const advance = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

describe("useDeleteUndo", () => {
  it("hides the batch at once and removes it once when the window ends", async () => {
    const { view, aiHistory } = await setup();
    await act(() => {
      view.result.current.start([3, 4], null);
    });
    expect(view.result.current.pending?.ids).toEqual([3, 4]);
    await advance(motion.aiHistory.undo - 1);
    expect(aiHistory.remove).not.toHaveBeenCalled();
    expect(view.result.current.pending).not.toBeNull();
    await advance(1);
    expect(aiHistory.remove).toHaveBeenCalledTimes(1);
    expect(aiHistory.remove).toHaveBeenCalledWith([3, 4]);
    expect(view.result.current.pending).toBeNull();
    await advance(motion.aiHistory.undo * 3);
    expect(aiHistory.remove).toHaveBeenCalledTimes(1);
  });

  it("never removes a batch that was undone, also after the window and after unmount", async () => {
    const { view, aiHistory } = await setup();
    await act(() => {
      view.result.current.start([3], null);
    });
    await act(() => {
      view.result.current.undo();
    });
    expect(view.result.current.pending).toBeNull();
    await advance(motion.aiHistory.undo * 2);
    await view.unmount();
    expect(aiHistory.remove).not.toHaveBeenCalled();
  });

  it("removes the batch once when the chat closes during the window", async () => {
    const { view, aiHistory } = await setup();
    await act(() => {
      view.result.current.start([3], null);
    });
    await view.unmount();
    await advance(motion.aiHistory.undo * 2);
    expect(aiHistory.remove).toHaveBeenCalledTimes(1);
    expect(aiHistory.remove).toHaveBeenCalledWith([3]);
  });

  it("removes the batch once when the app goes to the background", async () => {
    const { view, aiHistory } = await setup();
    await act(() => {
      view.result.current.start([3], null);
    });
    await act(() => {
      listener("background");
    });
    expect(aiHistory.remove).toHaveBeenCalledTimes(1);
    await advance(motion.aiHistory.undo * 2);
    expect(aiHistory.remove).toHaveBeenCalledTimes(1);
  });

  it("removes nothing when the app turns inactive, and undo still works after it", async () => {
    const { view, aiHistory } = await setup();
    await act(() => {
      view.result.current.start([3], null);
    });
    await act(() => {
      listener("inactive");
    });
    expect(aiHistory.remove).not.toHaveBeenCalled();
    expect(view.result.current.pending?.ids).toEqual([3]);
    await act(() => {
      view.result.current.undo();
    });
    await advance(motion.aiHistory.undo * 2);
    expect(aiHistory.remove).not.toHaveBeenCalled();
  });

  it("removes the first batch at once when a second delete starts, and gives the second its own window", async () => {
    const { view, aiHistory } = await setup();
    await act(() => {
      view.result.current.start([1], null);
    });
    const first = view.result.current.pending?.batch;
    await advance(motion.aiHistory.undo - 500);
    await act(() => {
      view.result.current.start([2], null);
    });
    expect(aiHistory.remove).toHaveBeenCalledTimes(1);
    expect(aiHistory.remove).toHaveBeenLastCalledWith([1]);
    expect(view.result.current.pending?.ids).toEqual([2]);
    expect(view.result.current.pending?.batch).not.toBe(first);
    await advance(motion.aiHistory.undo - 1);
    expect(aiHistory.remove).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(aiHistory.remove).toHaveBeenCalledTimes(2);
    expect(aiHistory.remove).toHaveBeenLastCalledWith([2]);
  });

  it("keeps a committed batch hidden until its remove settles", async () => {
    let finish: (outcome: { kind: "success"; data: null }) => void = () => undefined;
    const { view } = await setup(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await act(() => {
      view.result.current.start([7], null);
    });
    expect(view.result.current.hiddenIds).toEqual([7]);
    await advance(motion.aiHistory.undo);
    expect(view.result.current.pending).toBeNull();
    expect(view.result.current.hiddenIds).toEqual([7]);
    await act(async () => {
      finish({ kind: "success", data: null });
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(view.result.current.hiddenIds).toEqual([]);
  });

  it("calls onFailed with the batch when the remove fails, and shows the rows again", async () => {
    const { view, onFailed } = await setup(() =>
      Promise.resolve({ kind: "storage_failure", cause: "write" }),
    );
    await act(() => {
      view.result.current.start([5, 6], 9);
    });
    await advance(motion.aiHistory.undo);
    expect(onFailed).toHaveBeenCalledWith(expect.objectContaining({ ids: [5, 6], openId: 9 }));
    expect(view.result.current.hiddenIds).toEqual([]);
  });

  it("settles each batch on its own: the first failing while the second is in flight", async () => {
    const holds: ((outcome: Awaited<ReturnType<AiHistoryService["remove"]>>) => void)[] = [];
    const { view, onFailed } = await setup(
      () =>
        new Promise((resolve) => {
          holds.push(resolve);
        }),
    );
    await act(() => {
      view.result.current.start([1], 4);
    });
    await act(() => {
      view.result.current.start([2], null);
    });
    await advance(motion.aiHistory.undo);
    expect(holds).toHaveLength(2);
    expect(view.result.current.hiddenIds).toEqual([1, 2]);
    await act(async () => {
      holds[0]?.({ kind: "storage_failure", cause: "write" });
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(onFailed).toHaveBeenCalledWith(expect.objectContaining({ ids: [1], openId: 4 }));
    expect(view.result.current.hiddenIds).toEqual([2]);
  });

  it("does not call onFailed when a remove fails after the chat closed", async () => {
    let fail: (outcome: Awaited<ReturnType<AiHistoryService["remove"]>>) => void = () => undefined;
    const { view, onFailed } = await setup(
      () =>
        new Promise((resolve) => {
          fail = resolve;
        }),
    );
    await act(() => {
      view.result.current.start([8], null);
    });
    await view.unmount();
    await act(async () => {
      fail({ kind: "storage_failure", cause: "write" });
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(onFailed).not.toHaveBeenCalled();
  });
});
