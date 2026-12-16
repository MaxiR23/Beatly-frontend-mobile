// INFO: local data (the AI history in the phone's database): the usage and the list of conversations have no max-age, so staleTimeFor treats them as stale (a read of the device), and every write (pin, unpin, rename, remove, Delete history) invalidates the aiHistory prefix, so the list and the Settings count and size read again; a write that fails invalidates too. Delete history also drops the cached list, so no title of a deleted history is drawn from the cache on the next opening. The writes reject with an OutcomeError (a rename over the limit with an InvalidTitleError), which the screens draw as the generic error.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCore } from "../providers/CoreProvider.tsx";
import { OutcomeError } from "./outcomeError.ts";

// A title over the limit, rejected locally by core: nothing was written.
export class InvalidTitleError extends Error {
  constructor() {
    super("invalid");
    this.name = "InvalidTitleError";
  }
}

// The prefix every write invalidates.
export const aiHistoryQueryKey = ["aiHistory"] as const;
export const aiHistoryUsageQueryKey = ["aiHistory", "usage"] as const;
export const aiConversationsQueryKey = ["aiHistory", "conversations"] as const;

// The conversations of the phone, pinned first and then the most recent, as the core service lists them.
export function useAiConversations() {
  const { aiHistory } = useCore();
  // Device data: runs offline.
  return useQuery({
    queryKey: aiConversationsQueryKey,
    networkMode: "always",
    queryFn: async () => {
      const outcome = await aiHistory.list();
      if (outcome.kind !== "success") throw new OutcomeError(outcome);
      return outcome;
    },
    select: (outcome) => outcome.data,
  });
}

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
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: aiConversationsQueryKey });
      await queryClient.invalidateQueries({ queryKey: aiHistoryUsageQueryKey });
    },
  });
}

// Pins conversations; the list and the usage read again, also when it fails.
export function usePinAiConversations() {
  const { aiHistory } = useCore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: readonly number[]) => {
      const outcome = await aiHistory.pin(ids);
      if (outcome.kind !== "success") throw new OutcomeError(outcome);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: aiHistoryQueryKey }),
  });
}

export function useUnpinAiConversations() {
  const { aiHistory } = useCore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: readonly number[]) => {
      const outcome = await aiHistory.unpin(ids);
      if (outcome.kind !== "success") throw new OutcomeError(outcome);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: aiHistoryQueryKey }),
  });
}

// Deletes for good: the undo window is owned by the chat, which calls this once when it ends.
export function useRemoveAiConversations() {
  const { aiHistory } = useCore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: readonly number[]) => {
      const outcome = await aiHistory.remove(ids);
      if (outcome.kind !== "success") throw new OutcomeError(outcome);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: aiHistoryQueryKey }),
  });
}

// A name for a conversation; an empty one resets it, a too long one is invalid and rejects like a failed write.
export function useRenameAiConversation() {
  const { aiHistory } = useCore();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, title }: { id: number; title: string }) => {
      const outcome = await aiHistory.rename(id, title);
      if (outcome.kind === "invalid") throw new InvalidTitleError();
      if (outcome.kind !== "success") throw new OutcomeError(outcome);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: aiHistoryQueryKey }),
  });
}
