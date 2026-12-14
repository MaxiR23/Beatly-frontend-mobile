// packages/core/test/services/aiUnsavedPlaylists.test.ts
//
// Tests for the unsaved AI playlists store.
//
// Tested:
// - createAiUnsavedPlaylists: put, get, markSeen, markSaved, savedIdOf, clear and subscribe
//
// What is covered:
// - with data: a put playlist read by id with nothing seen, a put of the same id replacing it and keeping what was seen, a seen place marked with a new snapshot and a notification, a removal returning the playlist with its seen places, the oldest dropped past 20, a clear
// - expected empty: an id never put, a removal of an absent id, a mark on an absent id, a clear of an empty store, each notifying no one
// - Not applicable: ok:false reasons and transport failures, because the store is in memory and calls no API
//
// Run with: pnpm --filter @beatly/core test -- aiUnsavedPlaylists
//
// SEE: packages/core/src/services/aiUnsavedPlaylists.ts

import { describe, expect, it, vi } from "vitest";

import type { SearchSong } from "../../src/domain/search.ts";
import {
  AI_UNSAVED_PLAYLISTS_LIMIT,
  createAiUnsavedPlaylists,
} from "../../src/services/aiUnsavedPlaylists.ts";

const song = (id: string): SearchSong => ({
  track_id: id,
  title: `Song ${id}`,
  artists: [{ id: "ar1", name: "Artist" }],
  album: "Album",
  album_id: "a1",
  duration_seconds: 200,
  thumbnail_url: "",
  image: null,
});

const playlist = (id: string, title = "Night drive") => ({
  id,
  title,
  cover: { family: "noche" as const, hue: 5 },
  songs: [song("t1"), song("t2")],
});

describe("put and get", () => {
  it("keeps a put playlist and gets it by id with nothing seen", () => {
    const store = createAiUnsavedPlaylists();
    store.put(playlist("ai-1-2"));
    expect(store.get("ai-1-2")).toEqual({
      ...playlist("ai-1-2"),
      seen: { card: false, header: false },
    });
  });

  it("replaces a put of the same id keeping what was seen", () => {
    const store = createAiUnsavedPlaylists();
    store.put(playlist("a"));
    store.markSeen("a", "card");
    store.put(playlist("a", "Renamed"));
    expect(store.get("a")).toMatchObject({ title: "Renamed", seen: { card: true, header: false } });
  });

  it("drops the oldest past 20", () => {
    const store = createAiUnsavedPlaylists();
    for (let i = 0; i <= AI_UNSAVED_PLAYLISTS_LIMIT; i += 1) store.put(playlist(`id${String(i)}`));
    expect(store.get("id0")).toBeNull();
    expect(store.get("id1")).not.toBeNull();
    expect(store.get(`id${String(AI_UNSAVED_PLAYLISTS_LIMIT)}`)).not.toBeNull();
  });

  it("gets null for an id never put", () => {
    expect(createAiUnsavedPlaylists().get("nope")).toBeNull();
  });
});

describe("markSeen", () => {
  it("marks a place seen with a new snapshot and notifies", () => {
    const store = createAiUnsavedPlaylists();
    store.put(playlist("a"));
    const before = store.get("a");
    const listener = vi.fn();
    store.subscribe(listener);
    store.markSeen("a", "header");
    expect(store.get("a")?.seen).toEqual({ card: false, header: true });
    expect(store.get("a")).not.toBe(before);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("changes nothing and notifies no one for an absent id or a place already seen", () => {
    const store = createAiUnsavedPlaylists();
    store.put(playlist("a"));
    store.markSeen("a", "card");
    const listener = vi.fn();
    store.subscribe(listener);
    store.markSeen("nope", "card");
    store.markSeen("a", "card");
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("markSaved, savedIdOf and clear", () => {
  it("takes the playlist out, maps it to the saved id, notifies once and returns it with its seen places", () => {
    const store = createAiUnsavedPlaylists();
    store.put(playlist("a"));
    store.markSeen("a", "header");
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.markSaved("a", "p-a")).toMatchObject({
      id: "a",
      seen: { card: false, header: true },
    });
    expect(store.get("a")).toBeNull();
    expect(store.savedIdOf("a")).toBe("p-a");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("maps an absent id too and returns null", () => {
    const store = createAiUnsavedPlaylists();
    expect(store.markSaved("nope", "p-x")).toBeNull();
    expect(store.savedIdOf("nope")).toBe("p-x");
  });

  it("knows no saved id for an unknown or unsaved id", () => {
    const store = createAiUnsavedPlaylists();
    store.put(playlist("a"));
    expect(store.savedIdOf("a")).toBeNull();
    expect(store.savedIdOf("zzz")).toBeNull();
  });

  it("keeps the newest 20 mappings, dropping the oldest", () => {
    const store = createAiUnsavedPlaylists();
    for (let i = 0; i < AI_UNSAVED_PLAYLISTS_LIMIT + 1; i += 1)
      store.markSaved(`u${String(i)}`, `p${String(i)}`);
    expect(store.savedIdOf("u0")).toBeNull();
    expect(store.savedIdOf("u1")).toBe("p1");
    expect(store.savedIdOf(`u${String(AI_UNSAVED_PLAYLISTS_LIMIT)}`)).toBe(
      `p${String(AI_UNSAVED_PLAYLISTS_LIMIT)}`,
    );
  });

  it("notifies no one when clearing an empty store", () => {
    const store = createAiUnsavedPlaylists();
    const listener = vi.fn();
    store.subscribe(listener);
    store.clear();
    expect(listener).not.toHaveBeenCalled();
  });

  it("clears every playlist and mapping and notifies", () => {
    const store = createAiUnsavedPlaylists();
    store.put(playlist("a"));
    store.put(playlist("b"));
    store.markSaved("b", "p-b");
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.clear();
    expect(store.get("a")).toBeNull();
    expect(store.savedIdOf("b")).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.put(playlist("c"));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("clears a store holding only mappings and notifies", () => {
    const store = createAiUnsavedPlaylists();
    store.markSaved("a", "p-a");
    const listener = vi.fn();
    store.subscribe(listener);
    store.clear();
    expect(store.savedIdOf("a")).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
