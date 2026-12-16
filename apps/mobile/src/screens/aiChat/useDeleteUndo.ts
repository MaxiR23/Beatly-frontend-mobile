// INFO: the one owner of the 4 second undo of a delete. start(ids) hides the rows at once (the batch is pending) and holds one timer of motion.aiHistory.undo; the batch is removed, once, through core (useRemoveAiConversations), when the timer ends, when the app goes to the background (not on inactive: Control Center, the notification shade, a system alert and the app switcher also report it, and an irreversible delete must not run with Deshacer still on screen), when a second delete starts (the first batch is removed at once) or when the chat closes (the unmount). undo() empties the batch and calls nothing. A committed batch stays hidden (hiddenIds) until its remove has settled and the list has been read again, so the rows do not reappear between the commit and the re-read. A remove that fails while the chat is open calls onFailed with its batch, so the rows come back; each batch settles on its own promise (mutateAsync), so a second delete while the first remove is in flight does not drop the first one's failure; one that fails after the chat closed calls nothing here, is logged by the service and the rows stay in the database.
import { motion } from "@beatly/ui";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { useRemoveAiConversations } from "../../queries/useAiHistory.ts";

export interface PendingDelete {
  ids: readonly number[];
  // A new number per delete, so a second one starts a new snackbar.
  batch: number;
  // The open conversation inside this batch, to bring it back when the delete is undone or fails.
  openId: number | null;
}

interface UseDeleteUndoOptions {
  onFailed: (batch: PendingDelete) => void;
}

export function useDeleteUndo({ onFailed }: UseDeleteUndoOptions) {
  const remove = useRemoveAiConversations();
  const [pending, setPending] = useState<PendingDelete | null>(null);
  // Committed batches whose remove has not settled yet: still hidden.
  const [removing, setRemoving] = useState<readonly number[]>([]);
  // What the timer, the app state and the unmount read: the batch and its timer.
  const open = useRef<PendingDelete | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const counter = useRef(0);
  const failed = useRef(onFailed);
  const removeIds = useRef(remove.mutateAsync);
  const mounted = useRef(true);
  useEffect(() => {
    failed.current = onFailed;
    removeIds.current = remove.mutateAsync;
  });

  const release = (batch: PendingDelete) => {
    setRemoving((current) => current.filter((id) => !batch.ids.includes(id)));
  };

  const commit = () => {
    const batch = open.current;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    open.current = null;
    if (batch === null) return;
    setPending(null);
    setRemoving((current) => [...current, ...batch.ids]);
    // One promise per batch: mutate's per-call callbacks only run for the latest call, so an earlier batch still in flight would never settle.
    // The promise ends after the hook-level onSettled has re-read the list; after the chat closed it calls nothing.
    removeIds.current(batch.ids).then(
      () => {
        if (mounted.current) release(batch);
      },
      () => {
        if (!mounted.current) return;
        failed.current(batch);
        release(batch);
      },
    );
  };
  const latestCommit = useRef(commit);
  useEffect(() => {
    latestCommit.current = commit;
  });

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") latestCommit.current();
    });
    mounted.current = true;
    return () => {
      subscription.remove();
      latestCommit.current();
      mounted.current = false;
    };
  }, []);

  function start(ids: readonly number[], openId: number | null) {
    commit();
    counter.current += 1;
    const batch = { ids, batch: counter.current, openId };
    open.current = batch;
    setPending(batch);
    timer.current = setTimeout(() => {
      latestCommit.current();
    }, motion.aiHistory.undo);
  }

  function undo() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    open.current = null;
    setPending(null);
  }

  const hiddenIds = [...(pending?.ids ?? []), ...removing];
  return { pending, hiddenIds, start, undo };
}
