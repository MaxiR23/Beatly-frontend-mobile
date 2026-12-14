// INFO: whether an AI playlist's cover entrance still has to play: device data (the ids already seen, kept in the app's storage), so it runs offline and has no max-age, stale at once like the autoplay setting. animate is true only when the read answered "not seen"; ready is true once the read answered (or failed, which draws the cover still), so a seen cover never flashes an animation. entered marks the id seen: the cache first, so the cover is still from then on, and the storage after.
import type { AiCoverSeenOutcome } from "@beatly/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useCore } from "../providers/CoreProvider.tsx";
import { OutcomeError } from "./outcomeError.ts";

export const aiCoverSeenQueryKey = (id: string | null) => ["aiCoverSeen", id] as const;

export function useAiCoverAnimation(id: string | null) {
  const { aiCoverSeen } = useCore();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: aiCoverSeenQueryKey(id),
    enabled: id !== null,
    networkMode: "always",
    queryFn: async (): Promise<AiCoverSeenOutcome> => {
      if (id === null) throw new Error("enabled only with an id");
      const outcome = await aiCoverSeen.hasSeen(id);
      if (outcome.kind !== "success") throw new OutcomeError(outcome);
      return outcome;
    },
  });

  const seen: AiCoverSeenOutcome = { kind: "success", data: true };
  return {
    animate: query.data?.kind === "success" && !query.data.data,
    ready: query.isSuccess || query.isError,
    entered: () => {
      if (id === null) return;
      queryClient.setQueryData(aiCoverSeenQueryKey(id), seen);
      void aiCoverSeen.markSeen(id);
    },
  };
}
