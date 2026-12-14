// INFO: where the player's "playing from" leads: an own playlist (a saved AI playlist too, which plays under the same kind) to its route, an unsaved AI playlist to its own route only while it is in core's in-memory store, and no destination for any other source (it stays plain text).
import type { PlaybackSource } from "@beatly/core";

export interface SourceDestination {
  pathname: "/playlist/[id]" | "/playlist-ai/[id]";
  params: { id: string };
}

export function sourceDestination(
  source: PlaybackSource | null,
  unsavedKnown: boolean,
): SourceDestination | null {
  if (source === null) return null;
  if (source.kind === "playlist") return { pathname: "/playlist/[id]", params: { id: source.id } };
  if (source.kind === "ai" && unsavedKnown) {
    return { pathname: "/playlist-ai/[id]", params: { id: source.id } };
  }
  return null;
}
