// INFO: the AI key's status and its save and remove. The status is local data: no max-age, so staleTimeFor treats it as stale (a read of the device store), and it holds only none or the last four characters. Saving is not a TanStack mutation, because a mutation keeps its variables (the key) in the cache; useSaveAiKey keeps only its pending flag, its outcome and the attempt's time, and writes the new status into the cache (ADR 038).
import type { AiKeyRemoveOutcome, AiKeySaveOutcome, AiKeyStatusOutcome } from "@beatly/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { useCore } from "../providers/CoreProvider.tsx";
import { OutcomeError } from "./outcomeError.ts";

export const aiKeyQueryKey = ["aiKey"] as const;

function unwrap<T extends AiKeyStatusOutcome | AiKeyRemoveOutcome>(outcome: T): T {
  if (outcome.kind !== "success") throw new OutcomeError(outcome);
  return outcome;
}

export function useAiKeyStatus() {
  const { aiKey } = useCore();
  // Device data: runs offline.
  return useQuery({
    queryKey: aiKeyQueryKey,
    networkMode: "always",
    queryFn: async () => unwrap(await aiKey.status()),
    select: (outcome) => (outcome.kind === "success" ? outcome.data : ({ kind: "none" } as const)),
  });
}

interface SaveState {
  readonly pending: boolean;
  readonly outcome: AiKeySaveOutcome | null;
  readonly at: number | undefined;
}

export function useSaveAiKey() {
  const { aiKey } = useCore();
  const queryClient = useQueryClient();
  // Set synchronously, so a second call in the same render is ignored; state alone would still read false.
  const inFlight = useRef(false);
  const [state, setState] = useState<SaveState>({ pending: false, outcome: null, at: undefined });

  // The candidate is only this function's argument: never kept in state or in a ref.
  async function save(candidate: string): Promise<AiKeySaveOutcome | null> {
    if (inFlight.current) return null;
    inFlight.current = true;
    setState({ pending: true, outcome: null, at: state.at });
    const outcome = await aiKey.save(candidate);
    inFlight.current = false;
    if (outcome.kind === "saved") {
      queryClient.setQueryData(aiKeyQueryKey, { kind: "success", data: outcome.data });
    }
    setState({ pending: false, outcome, at: Date.now() });
    return outcome;
  }

  function reset() {
    setState({ pending: false, outcome: null, at: state.at });
  }

  return { save, pending: state.pending, outcome: state.outcome, submittedAt: state.at, reset };
}

export function useRemoveAiKey() {
  const { aiKey } = useCore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await aiKey.remove()),
    onSuccess: (outcome) => {
      queryClient.setQueryData(aiKeyQueryKey, outcome);
    },
  });
}
