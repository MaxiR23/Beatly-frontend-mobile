// INFO: whether the track menu's AI option still has to play its first-time icon animation: device data (a flag in the app's storage), so it runs offline and has no max-age, stale at once like the autoplay setting. animate is true only when the read answered "not seen" (a failed read draws the row still); started() marks it seen: the cache first, so the menu is still from then on, and the storage after.
import type { AiMenuIntroOutcome } from "@beatly/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useCore } from "../providers/CoreProvider.tsx";
import { OutcomeError } from "./outcomeError.ts";

export const aiMenuIntroQueryKey = ["aiMenuIntro"] as const;

export function useAiMenuIntro() {
  const { aiMenuIntro } = useCore();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: aiMenuIntroQueryKey,
    networkMode: "always",
    queryFn: async (): Promise<AiMenuIntroOutcome> => {
      const outcome = await aiMenuIntro.isSeen();
      if (outcome.kind !== "success") throw new OutcomeError(outcome);
      return outcome;
    },
  });

  const seen: AiMenuIntroOutcome = { kind: "success", data: true };
  return {
    animate: query.data?.kind === "success" && !query.data.data,
    started: () => {
      queryClient.setQueryData(aiMenuIntroQueryKey, seen);
      void aiMenuIntro.markSeen();
    },
  };
}
