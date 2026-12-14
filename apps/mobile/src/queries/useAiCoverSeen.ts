// INFO: whether an AI playlist's cover entrance still has to play in a place (the chat card or the playlist header): a saved playlist's seen list is device data (kept in the app's storage), an unsaved one's lives in core's in-memory store (nothing of it is written to disk); both run offline and have no max-age, stale at once like the autoplay setting. animate is true only when the read answered "not seen"; ready is true once the read answered (or failed, which draws the cover still), so a seen cover never flashes an animation; an unsaved id no longer in the store reads as seen. entered marks the id seen in that place: the cache first, so the cover is still from then on, and the store or the storage after.
import type { AiCoverPlace, AiCoverSeenOutcome } from "@beatly/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useCore } from "../providers/CoreProvider.tsx";
import { OutcomeError } from "./outcomeError.ts";

export interface AiCoverTarget {
  readonly kind: "saved" | "unsaved";
  readonly id: string;
}

export const aiCoverSeenQueryKey = (target: AiCoverTarget | null, place: AiCoverPlace) =>
  ["aiCoverSeen", place, target?.kind ?? null, target?.id ?? null] as const;

export function useAiCoverAnimation(target: AiCoverTarget | null, place: AiCoverPlace) {
  const { aiCoverSeen, aiUnsavedPlaylists } = useCore();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: aiCoverSeenQueryKey(target, place),
    enabled: target !== null,
    networkMode: "always",
    queryFn: async (): Promise<AiCoverSeenOutcome> => {
      if (target === null) throw new Error("enabled only with a target");
      if (target.kind === "unsaved") {
        return { kind: "success", data: aiUnsavedPlaylists.get(target.id)?.seen[place] ?? true };
      }
      const outcome = await aiCoverSeen.hasSeen(target.id, place);
      if (outcome.kind !== "success") throw new OutcomeError(outcome);
      return outcome;
    },
  });

  const seen: AiCoverSeenOutcome = { kind: "success", data: true };
  return {
    animate: query.data?.kind === "success" && !query.data.data,
    ready: query.isSuccess || query.isError,
    entered: () => {
      if (target === null) return;
      queryClient.setQueryData(aiCoverSeenQueryKey(target, place), seen);
      if (target.kind === "unsaved") aiUnsavedPlaylists.markSeen(target.id, place);
      else void aiCoverSeen.markSeen(target.id, place);
    },
  };
}
