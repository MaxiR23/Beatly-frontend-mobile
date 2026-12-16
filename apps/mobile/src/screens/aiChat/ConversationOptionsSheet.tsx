// INFO: the options of a conversation as a sheet, for Android and any build without the native menu: pin or unpin, rename and delete (destructive); choosing one closes the sheet first.
import type { AiConversationListItem } from "@beatly/core";
import { ActionRow, Sheet } from "@beatly/ui/native";
import { View } from "react-native";

import { useT } from "../../adapters/i18n.ts";
import { useWindowInsets } from "../../providers/WindowInsetsProvider.tsx";
import { useReduceMotion } from "../player/useReduceMotion.ts";
import { conversationOptions, type ConversationOptionKey } from "./conversationOptions.ts";

interface ConversationOptionsSheetProps {
  visible: boolean;
  item: AiConversationListItem;
  onClosed: () => void;
  onClose: () => void;
  onSelect: (key: ConversationOptionKey, item: AiConversationListItem) => void;
}

export function ConversationOptionsSheet({
  visible,
  item,
  onClosed,
  onClose,
  onSelect,
}: ConversationOptionsSheetProps) {
  const t = useT("aiChat");
  const reduceMotion = useReduceMotion();
  const insets = useWindowInsets();

  return (
    <Sheet
      reduceMotion={reduceMotion}
      visible={visible}
      onClosed={onClosed}
      onClose={onClose}
      closeLabel={t("close")}
      bottomInset={insets.bottom}
    >
      <View testID="ai-conversation-options-sheet">
        {conversationOptions(item.pinned).map((option) => (
          <ActionRow
            key={option.key}
            icon={option.icon}
            label={t(option.labelKey)}
            destructive={option.destructive}
            onPress={() => {
              onSelect(option.key, item);
            }}
          />
        ))}
      </View>
    </Sheet>
  );
}
