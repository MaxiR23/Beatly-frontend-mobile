// INFO: an unsaved AI playlist, read from core's in-memory store by its id, reachable from every tab and kept in that tab's stack.
import { PlaylistScreen } from "../../../../src/screens/playlist/PlaylistScreen.tsx";

export default function UnsavedAiPlaylistRoute() {
  return <PlaylistScreen source="ai" />;
}
