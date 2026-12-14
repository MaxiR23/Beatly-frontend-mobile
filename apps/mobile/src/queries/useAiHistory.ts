// INFO: local data (the AI history in the phone's database): the usage outcome has no max-age, so staleTimeFor treats it as stale (a read of the device), and deleting the history invalidates it.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCore } from "../providers/CoreProvider.tsx";
import { OutcomeError } from "./outcomeError.ts";

export const aiHistoryUsageQueryKey = ["aiHistory", "usage"] as const;

// The conversations with messages and the bytes the history uses.
export function useAiHistoryUsage() {
  const { aiHistory } = useCore();
  // Device data: runs offline.
  return useQuery({
    queryKey: aiHistoryUsageQueryKey,
    networkMode: "always",
    queryFn: async () => {
      const outcome = await aiHistory.usage();
      if (outcome.kind !== "success") throw new OutcomeError(outcome);
      return outcome;
    },
    select: (outcome) => outcome.data,
  });
}

// Delete history: the conversations and the unsaved AI playlists, from this phone.
export function useClearAiHistory() {
  const { aiHistory } = useCore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const outcome = await aiHistory.clear();
      if (outcome.kind !== "success") throw new OutcomeError(outcome);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aiHistoryUsageQueryKey }),
  });
}
