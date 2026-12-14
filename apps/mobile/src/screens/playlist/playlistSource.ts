// INFO: the route's source param as a playlist source; anything else is an own playlist, and the API answers playlist_not_found when it is not; and the playback source kind of each (an unsaved AI playlist plays under "ai").
import type { PlaylistSource } from "../../queries/usePlaylist.ts";

// What the playlist screen draws: an API playlist, or an unsaved AI playlist read from core's in-memory store (the route passes it, never the param).
export type ScreenSource = PlaylistSource | "ai";

export function playlistSource(param: string | undefined): PlaylistSource {
  return param === "liked" || param === "genre" ? param : "user";
}

// The playback source kind of each playlist source: an own playlist is "playlist", as on the API's up next.
export function playbackKindOf(
  source: ScreenSource,
): "playlist" | "genre_playlist" | "liked" | "ai" {
  if (source === "ai") return "ai";
  return source === "user" ? "playlist" : source === "genre" ? "genre_playlist" : "liked";
}
