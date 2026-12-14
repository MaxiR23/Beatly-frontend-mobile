// INFO: reads one unsaved AI playlist from core's in-memory store by its id, and redraws when it enters or leaves the store; null for no id or an id not in the store; useAiSavedId reads the saved playlist id an unsaved id was saved as (null until saved), so every screen or card of it follows to the saved playlist. The snapshot is the store's frozen entry, so useSyncExternalStore never loops.
import type { UnsavedAiPlaylist } from "@beatly/core";
import { useSyncExternalStore } from "react";

import { useCore } from "../../providers/CoreProvider.tsx";

export function useUnsavedAiPlaylist(id: string | null): UnsavedAiPlaylist | null {
  const { aiUnsavedPlaylists } = useCore();
  return useSyncExternalStore(aiUnsavedPlaylists.subscribe, () =>
    id === null ? null : aiUnsavedPlaylists.get(id),
  );
}

export function useAiSavedId(id: string | null): string | null {
  const { aiUnsavedPlaylists } = useCore();
  return useSyncExternalStore(aiUnsavedPlaylists.subscribe, () =>
    id === null ? null : aiUnsavedPlaylists.savedIdOf(id),
  );
}
