// INFO: the chosen AI and its key's status, choosing the AI and the model, the models list, and the key's save and remove. The status is local data: no max-age, so staleTimeFor treats it as stale (a read of the device store), and it holds only the AI, none or the last four characters and the model. The models list is asked of the AI itself, which sends no Beatly Cache-Control: it has no max-age either, so it is stale at once and no cache time is written here. Saving is not a TanStack mutation, because a mutation keeps its variables (the key) in the cache; useSaveAiKey keeps only its pending flag, its outcome and the attempt's time, and writes the new status into the cache (ADR 038).
import type {
  AiKeyRemoveOutcome,
  AiKeySaveOutcome,
  AiKeyStatus,
  AiKeyStatusOutcome,
  AiModel,
  AiModelsOutcome,
  AiProviderId,
} from "@beatly/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { useCore } from "../providers/CoreProvider.tsx";
import { OutcomeError } from "./outcomeError.ts";

export const aiKeyQueryKey = ["aiKey"] as const;
export const aiModelsQueryKey = ["aiModels"] as const;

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
    select: (outcome): AiKeyStatus =>
      outcome.kind === "success" ? outcome.data : { kind: "none", provider: "claude" },
  });
}

// True while the chosen AI has a key that works for it.
export function useAiActive(): boolean {
  return useAiKeyStatus().data?.kind === "active";
}

export function useChooseAiProvider() {
  const { aiKey } = useCore();
  const queryClient = useQueryClient();
  return useMutation({
    // The variable is an AI's id, not a secret.
    mutationFn: async (provider: AiProviderId) => unwrap(await aiKey.choose(provider)),
    onSuccess: (outcome) => {
      queryClient.setQueryData(aiKeyQueryKey, outcome);
      queryClient.removeQueries({ queryKey: aiModelsQueryKey });
    },
  });
}

export function useChooseAiModel() {
  const { aiKey } = useCore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (model: AiModel) => unwrap(await aiKey.chooseModel(model)),
    onSuccess: (outcome) => {
      queryClient.setQueryData(aiKeyQueryKey, outcome);
      void queryClient.invalidateQueries({ queryKey: aiModelsQueryKey });
    },
  });
}

// The models the stored key enables, asked of its AI when `enabled` (the model sheet is open). A could-not-verify is a failure drawn with its retry; an invalid key and no key are values the sheet draws.
export function useAiModels(enabled: boolean) {
  const { aiKey } = useCore();
  const provider = useAiKeyStatus().data?.provider ?? "claude";
  return useQuery({
    queryKey: [...aiModelsQueryKey, provider],
    enabled,
    networkMode: "online",
    queryFn: async (): Promise<Exclude<AiModelsOutcome, { kind: "could_not_verify" }>> => {
      const outcome = await aiKey.models();
      if (outcome.kind === "could_not_verify") {
        throw new OutcomeError({ kind: "transport_failure", cause: "network" });
      }
      if (outcome.kind === "storage_failure") throw new OutcomeError(outcome);
      return outcome;
    },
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
