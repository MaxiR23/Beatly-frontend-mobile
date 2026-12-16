// packages/core/test/services/unavailableTracks.test.ts
//
// Tests for the unavailable tracks store.
//
// Tested:
// - createUnavailableTracks over a fake storage and a fake log
//
// What is covered:
// - with data: hydrating the stored ids, marking (notify once, written oldest first), surviving a restart, keeping the newest 500
// - expected empty: nothing stored, a stable snapshot across reads with no change
// - transport failure (the storage analogue): a corrupt stored value, a failed read, a failed write, an id marked before hydration ended
// - an id already there or an empty id: no notify, no write
// - Not applicable: ok:false reasons, because the store calls no route
//
// Run with: pnpm --filter @beatly/core test -- unavailableTracks
//
// SEE: packages/core/src/services/unavailableTracks.ts

import { describe, expect, it, vi } from "vitest";

import {
  UNAVAILABLE_TRACKS_KEY,
  UNAVAILABLE_TRACKS_LIMIT,
  createUnavailableTracks,
} from "../../src/services/unavailableTracks.ts";
import { createFakeLog } from "../fakes/log.ts";
import { createFakeStorage } from "../fakes/storage.ts";

function setup(initial: Record<string, string> = {}) {
  const storage = createFakeStorage(initial);
  const log = createFakeLog();
  const store = createUnavailableTracks({ storage: storage.port, log: log.port });
  return { storage, log, store };
}

const stored = (storage: ReturnType<typeof createFakeStorage>) =>
  JSON.parse(storage.values.get(UNAVAILABLE_TRACKS_KEY) ?? "null") as unknown;

describe("createUnavailableTracks", () => {
  it("hydrates the stored ids and answers has for them", async () => {
    const { store } = setup({ [UNAVAILABLE_TRACKS_KEY]: JSON.stringify(["a", "b"]) });
    await store.idle();
    expect(store.has("a")).toBe(true);
    expect(store.has("b")).toBe(true);
    expect(store.has("c")).toBe(false);
    expect([...store.ids()]).toEqual(["a", "b"]);
  });

  it("marks an id, notifies once and writes the list oldest first", async () => {
    const { store, storage } = setup();
    await store.idle();
    const listener = vi.fn();
    store.subscribe(listener);
    store.mark("a");
    store.mark("b");
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.has("a")).toBe(true);
    await store.idle();
    expect(stored(storage)).toEqual(["a", "b"]);
  });

  it("keeps a marked id after a restart", async () => {
    const { store, storage } = setup();
    store.mark("a");
    await store.idle();
    const restarted = createUnavailableTracks({ storage: storage.port, log: createFakeLog().port });
    await restarted.idle();
    expect(restarted.has("a")).toBe(true);
  });

  it("keeps only the newest 500", async () => {
    const { store, storage } = setup();
    for (let i = 0; i < UNAVAILABLE_TRACKS_LIMIT + 2; i += 1) store.mark(`t${String(i)}`);
    await store.idle();
    expect(store.ids().size).toBe(UNAVAILABLE_TRACKS_LIMIT);
    expect(store.has("t0")).toBe(false);
    expect(store.has("t1")).toBe(false);
    expect(store.has("t2")).toBe(true);
    expect(store.has(`t${String(UNAVAILABLE_TRACKS_LIMIT + 1)}`)).toBe(true);
    expect((stored(storage) as string[]).length).toBe(UNAVAILABLE_TRACKS_LIMIT);
  });

  it("starts empty when nothing is stored, with a stable snapshot", async () => {
    const { store, log } = setup();
    await store.idle();
    expect(store.ids().size).toBe(0);
    expect(store.ids()).toBe(store.ids());
    expect(log.entries).toEqual([]);
  });

  it("ignores an id already there or an empty id without notifying or writing", async () => {
    const { store, storage } = setup({ [UNAVAILABLE_TRACKS_KEY]: JSON.stringify(["a"]) });
    await store.idle();
    const listener = vi.fn();
    store.subscribe(listener);
    const before = store.ids();
    store.mark("a");
    store.mark("");
    await store.idle();
    expect(listener).not.toHaveBeenCalled();
    expect(store.ids()).toBe(before);
    expect(stored(storage)).toEqual(["a"]);
  });

  it("reads a corrupt stored value as none and logs it", async () => {
    for (const raw of ["{not json", JSON.stringify({ a: 1 }), JSON.stringify([1, 2])]) {
      const { store, log } = setup({ [UNAVAILABLE_TRACKS_KEY]: raw });
      await store.idle();
      expect(store.ids().size).toBe(0);
      expect(log.entries.map((e) => [e.level, e.message])).toEqual([
        ["warn", "unavailable_tracks.schema"],
      ]);
    }
  });

  it("keeps answering from memory when the read fails", async () => {
    const storage = createFakeStorage();
    storage.fail("get");
    const log = createFakeLog();
    const store = createUnavailableTracks({ storage: storage.port, log: log.port });
    await store.idle();
    store.mark("a");
    expect(store.has("a")).toBe(true);
    expect(log.entries.map((e) => e.message)).toContain("unavailable_tracks.read");
  });

  it("never overwrites the stored list after a failed read", async () => {
    const storage = createFakeStorage({ [UNAVAILABLE_TRACKS_KEY]: JSON.stringify(["a", "b"]) });
    storage.fail("get");
    const store = createUnavailableTracks({ storage: storage.port, log: createFakeLog().port });
    await store.idle();
    store.mark("x");
    await store.idle();
    expect(store.has("x")).toBe(true);
    expect(JSON.parse(storage.values.get(UNAVAILABLE_TRACKS_KEY) ?? "null")).toEqual(["a", "b"]);
  });

  it("keeps answering from memory and logs when the write fails", async () => {
    const storage = createFakeStorage();
    storage.fail("set");
    const log = createFakeLog();
    const store = createUnavailableTracks({ storage: storage.port, log: log.port });
    store.mark("a");
    await store.idle();
    expect(store.has("a")).toBe(true);
    expect(log.entries.map((e) => [e.level, e.message])).toEqual([
      ["warn", "unavailable_tracks.write"],
    ]);
  });

  it("keeps an id marked before hydration ended", async () => {
    const { store, storage } = setup({ [UNAVAILABLE_TRACKS_KEY]: JSON.stringify(["a"]) });
    store.mark("b");
    await store.idle();
    expect([...store.ids()]).toEqual(["a", "b"]);
    expect(stored(storage)).toEqual(["a", "b"]);
  });
});
