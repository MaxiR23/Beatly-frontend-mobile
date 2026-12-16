// INFO: the state of the AI chat's history surfaces: which sheet is drawn (Recientes, a conversation's options or its rename) through useSheetPresence, whether Conversaciones is mounted and shown (the SlidePanel's open), the selection (null when not selecting), the title flashes, the floating error notice (cleared after motion.duration.notice) and the one undo of a delete (useDeleteUndo). Choosing a conversation hides what is open and opens it when that has closed, so it enters once the surface is gone. Pin, unpin and rename go through the mutations (an error draws the notice); delete hides the rows through the undo owner and, when the open conversation is among them, leaves it in the chat (Deshacer or a failed delete reads it again; the open conversation is carried per delete batch, so two deletes in a row each restore their own). back() is the Android back order inside the chat: selection mode, then Conversaciones; an open sheet takes the back first by itself.
import { motion } from "@beatly/ui";
import { useEffect, useRef, useState } from "react";

import type { AiConversationListItem } from "@beatly/core";
import { usePinAiConversations, useUnpinAiConversations } from "../../queries/useAiHistory.ts";
import type { useAiChatSession } from "../../queries/useAiChat.ts";
import { useSheetPresence } from "../trackMenu/useSheetPresence.ts";
import { useDeleteUndo } from "./useDeleteUndo.ts";

export type HistorySheet =
  | { sheet: "recents" }
  | { sheet: "options"; item: AiConversationListItem }
  | { sheet: "rename"; item: AiConversationListItem };

type Session = Pick<
  ReturnType<typeof useAiChatSession>,
  "currentId" | "open" | "leave" | "restore"
>;

export function useConversationHistory(session: Session) {
  const sheet = useSheetPresence<HistorySheet>();
  const pin = usePinAiConversations();
  const unpin = useUnpinAiConversations();
  const [listOpen, setListOpen] = useState(false);
  const [listShown, setListShown] = useState(false);
  const [selection, setSelection] = useState<readonly number[] | null>(null);
  const [flashes, setFlashes] = useState<Readonly<Record<number, number>>>({});
  const [notice, setNotice] = useState(false);
  // The conversation to open once what is open has closed.
  const afterClose = useRef<number | null>(null);
  // The conversation just renamed: its title flashes once the sheet has gone.
  const renamed = useRef<number | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => {
      setNotice(false);
    }, motion.duration.notice);
    return () => {
      clearTimeout(timer);
    };
  }, [notice]);

  const undo = useDeleteUndo({
    onFailed: (batch) => {
      setNotice(true);
      if (batch.openId !== null) session.restore(batch.openId);
    },
  });

  const flushAfterClose = () => {
    const id = afterClose.current;
    afterClose.current = null;
    if (id !== null) session.open(id);
  };

  return {
    sheet,
    listOpen,
    listShown,
    selection,
    flashes,
    notice,
    undo: undo.pending,
    hiddenIds: undo.hiddenIds,
    openRecents: () => {
      sheet.show({ sheet: "recents" });
    },
    // "Ver todas": the sheet leaves while Conversaciones comes in.
    seeAll: () => {
      sheet.hide();
      setListOpen(true);
      setListShown(true);
    },
    closeList: () => {
      setSelection(null);
      setListShown(false);
    },
    listClosed: () => {
      setListOpen(false);
      flushAfterClose();
    },
    // The sheet's onClosed: drops it (or opens the one waiting), then what was waiting for it.
    sheetClosed: () => {
      sheet.closed();
      flushAfterClose();
      const id = renamed.current;
      renamed.current = null;
      if (id !== null) setFlashes((current) => ({ ...current, [id]: (current[id] ?? 0) + 1 }));
    },
    // Opens a conversation once the sheet or Conversaciones that listed it has closed; the open one only closes them.
    pick: (id: number, from: "sheet" | "list") => {
      afterClose.current = id;
      if (from === "sheet") sheet.hide();
      else {
        setSelection(null);
        setListShown(false);
      }
    },
    showOptions: (item: AiConversationListItem) => {
      sheet.show({ sheet: "options", item });
    },
    showRename: (item: AiConversationListItem) => {
      sheet.show({ sheet: "rename", item });
    },
    renamedDone: (id: number) => {
      renamed.current = id;
    },
    startSelection: (id: number) => {
      setSelection([id]);
    },
    toggleSelection: (id: number) => {
      setSelection((current) =>
        current === null
          ? [id]
          : current.includes(id)
            ? current.filter((other) => other !== id)
            : [...current, id],
      );
    },
    endSelection: () => {
      setSelection(null);
    },
    setPinned: (ids: readonly number[], pinned: boolean) => {
      setSelection(null);
      (pinned ? pin : unpin).mutate(ids, {
        onError: () => {
          setNotice(true);
        },
      });
    },
    remove: (ids: readonly number[]) => {
      setSelection(null);
      const openId =
        session.currentId !== null && ids.includes(session.currentId) ? session.currentId : null;
      undo.start(ids, openId);
      if (openId !== null) session.leave(openId);
    },
    undoDelete: () => {
      const openId = undo.pending?.openId ?? null;
      undo.undo();
      if (openId !== null) session.restore(openId);
    },
    // True when it took the back: selection mode first, then Conversaciones.
    back: (): boolean => {
      if (selection !== null) {
        setSelection(null);
        return true;
      }
      if (listShown) {
        setListShown(false);
        return true;
      }
      return false;
    },
  };
}
