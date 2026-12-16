// INFO: reads core's unavailable tracks store and redraws when a track is added; the snapshot is the store's own set, replaced on every change, so useSyncExternalStore never loops.
import { useSyncExternalStore } from "react";

import { useCore } from "../../providers/CoreProvider.tsx";

export function useUnavailableTracks(): ReadonlySet<string> {
  const { unavailableTracks } = useCore();
  return useSyncExternalStore(unavailableTracks.subscribe, unavailableTracks.ids);
}
