// INFO: the options button of a conversation row: the system menu on iOS where the native module exists (narrow, so it fits the row), otherwise an IconButton "more" that opens the options sheet; both list pin or unpin, rename and delete (destructive).
import type { AiConversationListItem } from "@beatly/core";
import { IconButton, NativeMenu, isNativeMenuAvailable } from "@beatly/ui/native";

import { useT } from "../../adapters/i18n.ts";
import { conversationOptions, type ConversationOptionKey } from "./conversationOptions.ts";

interface ConversationMenuButtonProps {
  item: AiConversationListItem;
  onSelect: (key: ConversationOptionKey, item: AiConversationListItem) => void;
  onOpenSheet: (item: AiConversationListItem) => void;
}

export function ConversationMenuButton({
  item,
  onSelect,
  onOpenSheet,
}: ConversationMenuButtonProps) {
  const t = useT("aiChat");

  if (isNativeMenuAvailable()) {
    return (
      <NativeMenu
        narrow
        accessibilityLabel={t("history.more")}
        items={conversationOptions(item.pinned).map((option) => ({
          key: option.key,
          label: t(option.labelKey),
          icon: option.icon,
          destructive: option.destructive,
          onSelect: () => {
            onSelect(option.key, item);
          },
        }))}
      />
    );
  }
  return (
    <IconButton
      icon="more"
      narrow
      accessibilityLabel={t("history.more")}
      onPress={() => {
        onOpenSheet(item);
      }}
    />
  );
}
