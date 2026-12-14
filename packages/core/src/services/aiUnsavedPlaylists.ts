// INFO: the unsaved AI playlists store: the playlists the chat found that the user has not saved, kept in memory only and for as long as the app is open (closing the chat does not drop them, closing the app does; nothing is written to disk), the newest 20 at most; each holds its id, title, cover, found songs and whether its cover was already seen in the card and in the header; once saved, an unsaved id is remembered as the saved playlist id (the newest 20 as well, in memory only), so every screen or card of it can follow to the saved playlist; it holds nothing of the conversation or of the key; a snapshot per change plus subscribe, like the playback controller; never throws.
import type { AiCover } from "../domain/aiReply.ts";
import type { SearchSong } from "../domain/search.ts";
import type { AiCoverPlace } from "./aiCoverSeen.ts";

export const AI_UNSAVED_PLAYLISTS_LIMIT = 20;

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
  // Adds a playlist with nothing seen; an id already there is replaced keeping what was seen; the oldest past the limit is dropped.
  put: (playlist: Omit<UnsavedAiPlaylist, "seen">) => void;
  // Marks the cover seen in a place; an unknown id is ignored.
  markSeen: (id: string, place: AiCoverPlace) => void;
  // The playlist was saved: takes it out of the unsaved ones, remembers unsavedId -> savedId (also when it was absent: the playlist exists anyway; the oldest past the limit is dropped), notifies once and returns the removed entry, or null when absent.
  markSaved: (unsavedId: string, savedId: string) => UnsavedAiPlaylist | null;
  // The saved id an unsaved id was saved as, or null.
  savedIdOf: (id: string) => string | null;
  clear: () => void;
}

export function createAiUnsavedPlaylists(): AiUnsavedPlaylists {
  const playlists = new Map<string, UnsavedAiPlaylist>();
  const savedAs = new Map<string, string>();
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };

  return {
    get: (id) => playlists.get(id) ?? null,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    put: (playlist) => {
      const previous = playlists.get(playlist.id);
      playlists.delete(playlist.id);
      playlists.set(
        playlist.id,
        Object.freeze({
          ...playlist,
          seen: previous?.seen ?? Object.freeze({ card: false, header: false }),
        }),
      );
      while (playlists.size > AI_UNSAVED_PLAYLISTS_LIMIT) {
        const oldest = playlists.keys().next();
        if (oldest.done === true) break;
        playlists.delete(oldest.value);
      }
      notify();
    },
    markSeen: (id, place) => {
      const current = playlists.get(id);
      if (current === undefined || current.seen[place]) return;
      playlists.set(
        id,
        Object.freeze({ ...current, seen: Object.freeze({ ...current.seen, [place]: true }) }),
      );
      notify();
    },
    markSaved: (unsavedId, savedId) => {
      const current = playlists.get(unsavedId) ?? null;
      playlists.delete(unsavedId);
      savedAs.delete(unsavedId);
      savedAs.set(unsavedId, savedId);
      while (savedAs.size > AI_UNSAVED_PLAYLISTS_LIMIT) {
        const oldest = savedAs.keys().next();
        if (oldest.done === true) break;
        savedAs.delete(oldest.value);
      }
      notify();
      return current;
    },
    savedIdOf: (id) => savedAs.get(id) ?? null,
    clear: () => {
      if (playlists.size === 0 && savedAs.size === 0) return;
      playlists.clear();
      savedAs.clear();
      notify();
    },
  };
}
