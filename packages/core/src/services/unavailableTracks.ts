// INFO: the unavailable tracks store: the ids of the tracks the playback controller skipped as unavailable on this device (the newest 500), in memory and mirrored to the storage port as a JSON array of ids, oldest first; hydrated at creation, written through behind a queue (mark stays synchronous); a frozen snapshot per change plus subscribe, like the playback controller; a corrupt stored value reads as none and is logged; never throws, a failed read or write is logged by event name and the memory keeps answering; a failed read never overwrites the stored list: while the read is failed no write is made, and the marks of that session stay in memory only.
import { z } from "zod";

import type { LogPort } from "../ports/log.ts";
import type { StoragePort } from "../ports/storage.ts";

export const UNAVAILABLE_TRACKS_KEY = "beatly-unavailable-tracks";
export const UNAVAILABLE_TRACKS_LIMIT = 500;

export interface UnavailableTracks {
  // Properties, not methods: a screen hands them to useSyncExternalStore unbound. The snapshot is replaced on every change, never mutated.
  ids: () => ReadonlySet<string>;
  subscribe: (listener: () => void) => () => void;
  has: (trackId: string) => boolean;
  // Adds the id and notifies; an id already there is ignored (no notify, no write). An empty id is ignored.
  mark: (trackId: string) => void;
  // Resolves when the hydration and every write queued so far settled; for tests.
  idle: () => Promise<void>;
}

const storedSchema = z.array(z.string());

export function createUnavailableTracks(deps: {
  storage: StoragePort;
  log: LogPort;
}): UnavailableTracks {
  const { storage, log } = deps;
  const listeners = new Set<() => void>();
  // Oldest first.
  let list: readonly string[] = [];
  let snapshot: ReadonlySet<string> = Object.freeze(new Set<string>());
  // Set when the hydration read rejects: the memory then holds less than the storage, so no write may replace it.
  let readFailed = false;

  const replace = (next: readonly string[]): void => {
    list = next.slice(-UNAVAILABLE_TRACKS_LIMIT);
    snapshot = Object.freeze(new Set(list));
    for (const listener of [...listeners]) listener();
  };

  const parseStored = (raw: string): readonly string[] => {
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      log.warn("unavailable_tracks.schema");
      return [];
    }
    const parsed = storedSchema.safeParse(json);
    if (!parsed.success) {
      log.warn("unavailable_tracks.schema");
      return [];
    }
    return parsed.data;
  };

  const hydrate = async (): Promise<void> => {
    let stored: readonly string[] = [];
    try {
      const raw = await storage.get(UNAVAILABLE_TRACKS_KEY);
      if (raw !== null) stored = parseStored(raw);
    } catch {
      readFailed = true;
      log.warn("unavailable_tracks.read");
    }
    const marked = list.filter((id) => !stored.includes(id));
    const merged = [...new Set([...stored, ...marked])].slice(-UNAVAILABLE_TRACKS_LIMIT);
    if (merged.length !== list.length || merged.some((id, i) => id !== list[i])) replace(merged);
  };

  // The queue never rejects: each link logs its own failure.
  let queue: Promise<void> = hydrate();

  const write = async (): Promise<void> => {
    if (readFailed) return;
    try {
      await storage.set(UNAVAILABLE_TRACKS_KEY, JSON.stringify(list));
    } catch {
      log.warn("unavailable_tracks.write");
    }
  };

  return {
    ids: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    has: (trackId) => snapshot.has(trackId),
    mark: (trackId) => {
      if (trackId === "" || snapshot.has(trackId)) return;
      replace([...list, trackId]);
      queue = queue.then(write);
    },
    idle: () => queue,
  };
}
