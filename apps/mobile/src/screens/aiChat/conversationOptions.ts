// INFO: the options of a conversation, in order: pin or unpin, rename, then delete (destructive), for the native menu and the options sheet; the shape of the playlist options.
import type { IconName } from "@beatly/ui/native";

export type ConversationOptionKey = "pin" | "unpin" | "rename" | "delete";

export interface ConversationOption {
  key: ConversationOptionKey;
  labelKey: `history.actions.${ConversationOptionKey}`;
  icon: IconName;
  destructive: boolean;
}

export function conversationOptions(pinned: boolean): readonly ConversationOption[] {
  return [
    {
      key: pinned ? "unpin" : "pin",
      labelKey: pinned ? "history.actions.unpin" : "history.actions.pin",
      icon: "pin",
      destructive: false,
    },
    { key: "rename", labelKey: "history.actions.rename", icon: "pencil", destructive: false },
    { key: "delete", labelKey: "history.actions.delete", icon: "trash", destructive: true },
  ];
}
