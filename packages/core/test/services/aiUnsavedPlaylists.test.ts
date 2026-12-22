// packages/core/test/services/aiUnsavedPlaylists.test.ts
//
// Tests for the unsaved AI playlists store, over the node:sqlite fake with the real migrations.
//
// Tested:
// - createAiUnsavedPlaylists: put, get, markSeen, setColors, markSaved, savedIdOf, forget, forgetIds, idle and subscribe
// - the database: a put playlist survives a reopen, the seen places and the saved id survive a reopen, more than 20 are kept, a failed write is logged without a title, a failed read starts empty, forget drops a write queued before it, the store waits for the migrations
//
// What is covered:
// - with data: a put playlist read by id with nothing seen, a put of the same id replacing it and keeping what was seen, a seen place marked with a new snapshot and a notification, a removal returning the playlist with its seen places, no cap, a forget, a forgetIds dropping only those ids and keeping the others, the mappings and the table
// - expected empty: an id never put, a removal of an absent id, a mark on an absent id, a forget of an empty store, a forgetIds of ids not in the store, each notifying no one; a reopen of an empty table
// - setColors: a new snapshot, one notification and the row updated keeping what was seen and an existing color; an unknown id or no change notifying and writing nothing; a deleted row not brought back; a rejected write logged
// - failure (the local equivalent of a transport failure): a database that rejects a write or a read, a row that fails its schema, a failed migration
// - Not applicable: ok:false reasons, because the store calls no API
//
// Run with: pnpm --filter @beatly/core test -- aiUnsavedPlaylists
//
// SEE: packages/core/src/services/aiUnsavedPlaylists.ts

import { describe, expect, it, vi } from "vitest";

import { migrate, type MigrateOutcome } from "../../src/db/migrations.ts";
import type { SearchSong } from "../../src/domain/search.ts";
import { createAiUnsavedPlaylists } from "../../src/services/aiUnsavedPlaylists.ts";
import { createFakeDb, type FakeDb } from "../fakes/db.ts";
import { tiers } from "../fakes/images.ts";
import { createFakeLog } from "../fakes/log.ts";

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

// A store over a migrated in-memory database; the same db can be reopened with open() again.
async function setup() {
  const db = createFakeDb();
  const log = createFakeLog();
  const migrated = migrate(db.port, log.port);
  await migrated;
  const open = (ready: Promise<MigrateOutcome> = migrated) =>
    createAiUnsavedPlaylists({ db: db.port, log: log.port, migrated: ready, now: () => 1000 });
  // The first store is created when a test asks for it, so a test that only reopens does not hydrate one before it prepares the db.
  let first: ReturnType<typeof open> | null = null;
  return {
    db,
    log,
    open,
    get store() {
      first ??= open();
      return first;
    },
  };
}

const rowCount = (db: FakeDb, table: string): number =>
  Number(Object.values(db.raw.prepare(`SELECT COUNT(*) FROM ${table}`).get() ?? {})[0]);

const playlist = (id: string, title = "Night drive") => ({
  id,
  title,
  cover: { family: "noche" as const, hue: 5 },
  songs: [song("t1"), song("t2")],
});

describe("put and get", () => {
  it("keeps a put playlist and gets it by id with nothing seen", async () => {
    const { store } = await setup();
    store.put(playlist("ai-1-2"));
    expect(store.get("ai-1-2")).toEqual({
      ...playlist("ai-1-2"),
      seen: { card: false, header: false },
    });
  });

  it("replaces a put of the same id keeping what was seen", async () => {
    const { store } = await setup();
    store.put(playlist("a"));
    store.markSeen("a", "card");
    store.put(playlist("a", "Renamed"));
    expect(store.get("a")).toMatchObject({ title: "Renamed", seen: { card: true, header: false } });
  });

  it("keeps more than 20 playlists, all readable after a reopen", async () => {
    const { store, open } = await setup();
    for (let i = 0; i < 25; i += 1) store.put(playlist(`id${String(i)}`));
    expect(store.get("id0")).not.toBeNull();
    await store.idle();
    const reopened = open();
    await reopened.idle();
    for (let i = 0; i < 25; i += 1) expect(reopened.get(`id${String(i)}`)).not.toBeNull();
  });

  it("gets null for an id never put and reopens an empty table empty", async () => {
    const { store, open } = await setup();
    expect(store.get("nope")).toBeNull();
    const reopened = open();
    await reopened.idle();
    expect(reopened.get("nope")).toBeNull();
  });
});

describe("markSeen", () => {
  it("marks a place seen with a new snapshot and notifies", async () => {
    const { store } = await setup();
    store.put(playlist("a"));
    const before = store.get("a");
    const listener = vi.fn();
    store.subscribe(listener);
    store.markSeen("a", "header");
    expect(store.get("a")?.seen).toEqual({ card: false, header: true });
    expect(store.get("a")).not.toBe(before);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("changes nothing and notifies no one for an absent id or a place already seen", async () => {
    const { store } = await setup();
    store.put(playlist("a"));
    store.markSeen("a", "card");
    const listener = vi.fn();
    store.subscribe(listener);
    store.markSeen("nope", "card");
    store.markSeen("a", "card");
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("setColors", () => {
  const colored = (id: string) => ({
    ...playlist(id),
    songs: [
      { ...song("t1"), image: tiers("t1", null) },
      { ...song("t2"), image: tiers("t2", "#000000") },
    ],
  });
  const colors = new Map([
    [tiers("t1").small, "#111111"],
    [tiers("t2").small, "#222222"],
  ]);

  it("fills the missing colors in a new snapshot and the row, keeping seen, and notifies once", async () => {
    const { store, open } = await setup();
    store.put(colored("a"));
    store.markSeen("a", "card");
    const before = store.get("a");
    const listener = vi.fn();
    store.subscribe(listener);
    store.setColors("a", colors);
    expect(store.get("a")).not.toBe(before);
    expect(store.get("a")?.songs.map((s) => s.image?.color)).toEqual(["#111111", "#000000"]);
    expect(listener).toHaveBeenCalledTimes(1);
    await store.idle();
    const reopened = open();
    await reopened.idle();
    expect(reopened.get("a")).toEqual(store.get("a"));
    expect(reopened.get("a")?.seen.card).toBe(true);
  });

  it("writes nothing and notifies no one for an unknown id or no change", async () => {
    const { store, db } = await setup();
    store.put(colored("a"));
    await store.idle();
    const listener = vi.fn();
    store.subscribe(listener);
    const run = vi.spyOn(db.port, "run");
    store.setColors("nope", colors);
    store.setColors("a", new Map([["test://other", "#111111"]]));
    await store.idle();
    expect(run).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
  });

  it("does not bring a deleted row back", async () => {
    const { store, db } = await setup();
    store.put(colored("a"));
    await store.idle();
    db.raw.exec("DELETE FROM ai_playlists");
    store.setColors("a", colors);
    await store.idle();
    expect(rowCount(db, "ai_playlists")).toBe(0);
  });

  it("logs a rejected write and keeps the colors in memory", async () => {
    const { store, db, log } = await setup();
    store.put(colored("a"));
    await store.idle();
    db.fail("run");
    store.setColors("a", colors);
    await store.idle();
    expect(store.get("a")?.songs[0]?.image?.color).toBe("#111111");
    expect(log.entries.map((e) => e.message)).toEqual(["ai_unsaved.db_failure"]);
  });
});

describe("markSaved, savedIdOf, forget and forgetIds", () => {
  it("takes the playlist out, maps it to the saved id, notifies once and returns it with its seen places", async () => {
    const { store } = await setup();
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

  it("maps an absent id too and returns null", async () => {
    const { store } = await setup();
    expect(store.markSaved("nope", "p-x")).toBeNull();
    expect(store.savedIdOf("nope")).toBe("p-x");
  });

  it("knows no saved id for an unknown or unsaved id", async () => {
    const { store } = await setup();
    store.put(playlist("a"));
    expect(store.savedIdOf("a")).toBeNull();
    expect(store.savedIdOf("zzz")).toBeNull();
  });

  it("notifies no one when forgetting an empty store", async () => {
    const { store } = await setup();
    const listener = vi.fn();
    store.subscribe(listener);
    store.forget();
    expect(listener).not.toHaveBeenCalled();
  });

  it("forgets every playlist and mapping and notifies", async () => {
    const { store } = await setup();
    store.put(playlist("a"));
    store.put(playlist("b"));
    store.markSaved("b", "p-b");
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.forget();
    expect(store.get("a")).toBeNull();
    expect(store.savedIdOf("b")).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.put(playlist("c"));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("forgets a store holding only mappings and notifies", async () => {
    const { store } = await setup();
    store.markSaved("a", "p-a");
    const listener = vi.fn();
    store.subscribe(listener);
    store.forget();
    expect(store.savedIdOf("a")).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("forgetIds drops only those ids, keeps the others, the mappings and the table, and notifies once", async () => {
    const { store, db } = await setup();
    store.put(playlist("a"));
    store.put(playlist("b"));
    store.put(playlist("c"));
    store.markSaved("c", "p-c");
    await store.idle();
    const listener = vi.fn();
    store.subscribe(listener);
    store.forgetIds(["a", "missing"]);
    expect(store.get("a")).toBeNull();
    expect(store.get("b")?.id).toBe("b");
    expect(store.savedIdOf("c")).toBe("p-c");
    expect(listener).toHaveBeenCalledTimes(1);
    await store.idle();
    expect(rowCount(db, "ai_playlists")).toBe(3);
  });

  it("forgetIds of ids not in the store notifies no one", async () => {
    const { store } = await setup();
    store.put(playlist("a"));
    const listener = vi.fn();
    store.subscribe(listener);
    store.forgetIds(["x", "y"]);
    store.forgetIds([]);
    expect(store.get("a")?.id).toBe("a");
    expect(listener).not.toHaveBeenCalled();
  });

  it("a put of a forgotten id is ignored until forget clears the memory of it", async () => {
    const { store, db } = await setup();
    store.forgetIds(["a"]);
    const listener = vi.fn();
    store.subscribe(listener);
    store.put(playlist("a"));
    await store.idle();
    expect(store.get("a")).toBeNull();
    expect(rowCount(db, "ai_playlists")).toBe(0);
    expect(listener).not.toHaveBeenCalled();
    store.forget();
    store.put(playlist("a"));
    expect(store.get("a")?.id).toBe("a");
  });

  it("drops a write queued before the forget and stores nothing of it", async () => {
    const { store, db } = await setup();
    store.put(playlist("a"));
    store.forget();
    await store.idle();
    expect(rowCount(db, "ai_playlists")).toBe(0);
  });
});

describe("the database", () => {
  it("a put playlist survives a reopen", async () => {
    const { store, open } = await setup();
    store.put(playlist("ai-1-2"));
    await store.idle();
    const reopened = open();
    await reopened.idle();
    expect(reopened.get("ai-1-2")).toEqual({
      ...playlist("ai-1-2"),
      seen: { card: false, header: false },
    });
  });

  it("the seen places and the saved id survive a reopen", async () => {
    const { store, open } = await setup();
    store.put(playlist("a"));
    store.put(playlist("b"));
    store.markSeen("a", "card");
    store.markSeen("a", "header");
    store.markSaved("b", "p-b");
    await store.idle();
    const reopened = open();
    await reopened.idle();
    expect(reopened.get("a")?.seen).toEqual({ card: true, header: true });
    expect(reopened.get("b")).toBeNull();
    expect(reopened.savedIdOf("b")).toBe("p-b");
  });

  it("a put replaced after a reopen keeps the stored seen places", async () => {
    const { store, open } = await setup();
    store.put(playlist("a"));
    store.markSeen("a", "card");
    await store.idle();
    const reopened = open();
    await reopened.idle();
    reopened.put(playlist("a", "Renamed"));
    await reopened.idle();
    const third = open();
    await third.idle();
    expect(third.get("a")).toMatchObject({ title: "Renamed", seen: { card: true, header: false } });
  });

  it("notifies once when the hydration finds playlists, and what was put before wins", async () => {
    const { store, open } = await setup();
    store.put(playlist("a", "Stored"));
    await store.idle();
    const reopened = open();
    reopened.put(playlist("a", "Fresh"));
    const listener = vi.fn();
    reopened.subscribe(listener);
    await reopened.idle();
    expect(reopened.get("a")?.title).toBe("Fresh");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("a failed write is logged without a title and the memory still answers", async () => {
    const { store, db, log } = await setup();
    db.fail("run");
    store.put(playlist("a", "Secret title"));
    await store.idle();
    expect(store.get("a")?.title).toBe("Secret title");
    expect(log.entries).toEqual([
      { level: "warn", message: "ai_unsaved.db_failure", fields: { op: "write", cause: "write" } },
    ]);
    expect(JSON.stringify(log.entries)).not.toContain("Secret title");
  });

  it("a failed read starts empty and logs the cause", async () => {
    const { db, log, open } = await setup();
    db.fail("all");
    const store = open();
    await store.idle();
    expect(store.get("a")).toBeNull();
    expect(log.entries).toEqual([
      { level: "warn", message: "ai_unsaved.db_failure", fields: { op: "read", cause: "read" } },
    ]);
  });

  it("a row that fails its schema starts the store empty and logs schema", async () => {
    const { db, log, open } = await setup();
    db.raw.exec(
      "INSERT INTO ai_playlists (id, created_at, title, cover, songs, seen_card, seen_header) VALUES ('a', 1, 't', 'not json', '[]', 0, 0)",
    );
    const store = open();
    await store.idle();
    expect(store.get("a")).toBeNull();
    expect(log.entries).toEqual([
      { level: "warn", message: "ai_unsaved.db_failure", fields: { op: "read", cause: "schema" } },
    ]);
  });

  it("waits for the migrations before reading", async () => {
    const db = createFakeDb();
    const log = createFakeLog();
    const migrated = migrate(db.port, log.port);
    const store = createAiUnsavedPlaylists({ db: db.port, log: log.port, migrated });
    store.put(playlist("a"));
    await store.idle();
    expect(rowCount(db, "ai_playlists")).toBe(1);
  });

  it("memory only when the migrations failed: logs the read and writes nothing", async () => {
    const db = createFakeDb();
    const log = createFakeLog();
    const store = createAiUnsavedPlaylists({
      db: db.port,
      log: log.port,
      migrated: Promise.resolve({ kind: "storage_failure", cause: "write" }),
    });
    store.put(playlist("a"));
    await store.idle();
    expect(store.get("a")).not.toBeNull();
    expect(log.entries).toEqual([
      { level: "warn", message: "ai_unsaved.db_failure", fields: { op: "read", cause: "write" } },
    ]);
  });
});
