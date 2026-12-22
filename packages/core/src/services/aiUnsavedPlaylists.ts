// INFO: the unsaved AI playlists store: the playlists the chat found that the user has not saved, kept in the local database (the db port, table ai_playlists) and mirrored in memory, with no cap, surviving closing the app and deleted only by the history's delete, a conversation's removal and by sign out; each holds its id, title, cover, found songs and whether its cover was already seen in the card and in the header; a song's missing color is filled in later (an update of the row, never an insert); once saved, an unsaved id is remembered as the saved playlist id (also in the database), so every screen or card of it can follow to the saved playlist; it holds nothing of the conversation or of the key; hydrated from the table at start, then written through behind a queue (the writer methods stay synchronous); a snapshot per change plus subscribe, like the playback controller; never throws, a failed write is logged by event name and op only and the memory keeps answering.
import { z } from "zod";

import type { MigrateOutcome } from "../db/migrations.ts";
import {
  aiPlaylistRowSchema,
  aiStoredCoverSchema,
  aiStoredSongsSchema,
} from "../domain/aiHistory.ts";
import type { AiCover } from "../domain/aiReply.ts";
import { withColor } from "../domain/image.ts";
import type { SearchSong } from "../domain/search.ts";
import type { DbPort } from "../ports/db.ts";
import type { LogPort } from "../ports/log.ts";
import type { AiCoverPlace } from "./aiCoverSeen.ts";

export interface UnsavedAiPlaylist {
  readonly id: string;
  readonly title: string;
  readonly cover: AiCover;
  readonly songs: readonly SearchSong[];
  readonly seen: { readonly card: boolean; readonly header: boolean };
}

export interface AiUnsavedPlaylists {
  // The playlist of an unsaved id, or null when it is not in the store.
  get: (id: string) => UnsavedAiPlaylist | null;
  subscribe: (listener: () => void) => () => void;
  // Adds a playlist with nothing seen; an id already there is replaced keeping what was seen. An id the history's remove forgot is ignored (no memory entry, no row, no notification): its conversation is gone, and ids embed the conversation's created_at, so no other conversation can put it.
  put: (playlist: Omit<UnsavedAiPlaylist, "seen">) => void;
  // Marks the cover seen in a place; an unknown id is ignored.
  markSeen: (id: string, place: AiCoverPlace) => void;
  // Fills the missing colors of the playlist's songs (by their image's small url); an unknown id or no song changed does nothing.
  setColors: (id: string, colors: ReadonlyMap<string, string>) => void;
  // The playlist was saved: takes it out of the unsaved ones, remembers unsavedId -> savedId (also when it was absent: the playlist exists anyway), notifies once and returns the removed entry, or null when absent.
  markSaved: (unsavedId: string, savedId: string) => UnsavedAiPlaylist | null;
  // The saved id an unsaved id was saved as, or null.
  savedIdOf: (id: string) => string | null;
  // Drops the memory (not the table: the history's clear deletes it) and every write queued before; for Delete history and sign out.
  forget: () => void;
  // Drops these unsaved ids from the memory (not the table: the history's remove deletes their rows) and remembers them as removed, so a later put of one is ignored until forget; an id not in the memory is only remembered; notifies once when one was there. For removing conversations.
  forgetIds: (ids: readonly string[]) => void;
  // Resolves when the hydration and every write queued so far settled; for tests.
  idle: () => Promise<void>;
}

class RowSchemaError extends Error {}

function parseRows<T>(schema: z.ZodType<T>, rows: unknown): T {
  const parsed = schema.safeParse(rows);
  if (!parsed.success) throw new RowSchemaError("row does not match its schema");
  return parsed.data;
}

function parseJson<T>(schema: z.ZodType<T>, raw: string): T {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new RowSchemaError("a column is not JSON");
  }
  return parseRows(schema, json);
}

export function createAiUnsavedPlaylists(deps: {
  db: DbPort;
  log: LogPort;
  migrated: Promise<MigrateOutcome>;
  now?: () => number;
}): AiUnsavedPlaylists {
  const { db, log, migrated } = deps;
  const now = deps.now ?? Date.now;
  let playlists = new Map<string, UnsavedAiPlaylist>();
  let savedAs = new Map<string, string>();
  // The ids forgetIds dropped: a put of one is ignored. Cleared by forget.
  let removed = new Set<string>();
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  // Bumped by forget: a job queued before it is skipped.
  let generation = 0;
  let ready = false;

  const failure = (op: "read" | "write", cause: "read" | "write" | "schema"): void => {
    log.warn("ai_unsaved.db_failure", { op, cause });
  };

  async function hydrate(gen: number): Promise<void> {
    const outcome = await migrated;
    if (outcome.kind !== "success") {
      failure("read", outcome.cause);
      return;
    }
    const loaded = new Map<string, UnsavedAiPlaylist>();
    const loadedSaved = new Map<string, string>();
    try {
      const rows = parseRows(
        z.array(aiPlaylistRowSchema),
        await db.all("SELECT * FROM ai_playlists ORDER BY created_at"),
      );
      for (const row of rows) {
        if (row.saved_id !== null) {
          loadedSaved.set(row.id, row.saved_id);
          continue;
        }
        loaded.set(
          row.id,
          Object.freeze({
            id: row.id,
            title: row.title,
            cover: parseJson(aiStoredCoverSchema, row.cover),
            songs: parseJson(aiStoredSongsSchema, row.songs),
            seen: Object.freeze({ card: row.seen_card === 1, header: row.seen_header === 1 }),
          }),
        );
      }
    } catch (error) {
      failure("read", error instanceof RowSchemaError ? "schema" : "read");
      ready = true;
      return;
    }
    ready = true;
    if (gen !== generation) return;
    // What was put or saved before the read finished wins over the table.
    for (const [id, playlist] of loaded) {
      if (!playlists.has(id) && !savedAs.has(id)) playlists.set(id, playlist);
    }
    for (const [id, savedId] of loadedSaved) {
      if (!savedAs.has(id) && !playlists.has(id)) savedAs.set(id, savedId);
    }
    if (loaded.size > 0 || loadedSaved.size > 0) notify();
  }

  let tail: Promise<void> = hydrate(generation);

  // A write behind the queue, skipped when forget ran after it was queued or the database never came up.
  function enqueue(work: () => Promise<void>): void {
    const gen = generation;
    tail = tail.then(async () => {
      if (gen !== generation || !ready) return;
      try {
        await work();
      } catch {
        failure("write", "write");
      }
    });
  }

  return {
    get: (id) => playlists.get(id) ?? null,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    put: (playlist) => {
      if (removed.has(playlist.id)) return;
      const previous = playlists.get(playlist.id);
      playlists.delete(playlist.id);
      playlists.set(
        playlist.id,
        Object.freeze({
          ...playlist,
          seen: previous?.seen ?? Object.freeze({ card: false, header: false }),
        }),
      );
      const createdAt = now();
      enqueue(() =>
        db.run(
          `INSERT INTO ai_playlists (id, created_at, title, cover, songs, seen_card, seen_header, saved_id)
VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
ON CONFLICT(id) DO UPDATE SET title = excluded.title, cover = excluded.cover, songs = excluded.songs`,
          [
            playlist.id,
            createdAt,
            playlist.title,
            JSON.stringify(playlist.cover),
            JSON.stringify(playlist.songs),
            previous?.seen.card === true ? 1 : 0,
            previous?.seen.header === true ? 1 : 0,
          ],
        ),
      );
      notify();
    },
    markSeen: (id, place) => {
      const current = playlists.get(id);
      if (current === undefined || current.seen[place]) return;
      playlists.set(
        id,
        Object.freeze({ ...current, seen: Object.freeze({ ...current.seen, [place]: true }) }),
      );
      const column = place === "card" ? "seen_card" : "seen_header";
      enqueue(() => db.run(`UPDATE ai_playlists SET ${column} = 1 WHERE id = ?`, [id]));
      notify();
    },
    setColors: (id, colors) => {
      const current = playlists.get(id);
      if (current === undefined) return;
      const songs = current.songs.map((song) => {
        const image = withColor(song.image, colors);
        return image === song.image ? song : { ...song, image };
      });
      if (songs.every((song, i) => song === current.songs[i])) return;
      playlists.set(id, Object.freeze({ ...current, songs }));
      enqueue(() =>
        db.run("UPDATE ai_playlists SET songs = ? WHERE id = ?", [JSON.stringify(songs), id]),
      );
      notify();
    },
    markSaved: (unsavedId, savedId) => {
      const current = playlists.get(unsavedId) ?? null;
      playlists.delete(unsavedId);
      savedAs.set(unsavedId, savedId);
      enqueue(() =>
        db.run("UPDATE ai_playlists SET saved_id = ? WHERE id = ?", [savedId, unsavedId]),
      );
      notify();
      return current;
    },
    savedIdOf: (id) => savedAs.get(id) ?? null,
    forget: () => {
      generation += 1;
      removed = new Set();
      if (playlists.size === 0 && savedAs.size === 0) return;
      playlists = new Map();
      savedAs = new Map();
      notify();
    },
    forgetIds: (ids) => {
      let any = false;
      for (const id of ids) {
        removed.add(id);
        if (playlists.delete(id)) any = true;
      }
      if (any) notify();
    },
    idle: async () => {
      let seen: Promise<void>;
      do {
        seen = tail;
        await seen;
      } while (seen !== tail);
    },
  };
}
