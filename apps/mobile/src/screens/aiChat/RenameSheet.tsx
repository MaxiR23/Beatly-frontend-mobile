// INFO: the rename sheet of a conversation: a title, the name field in the AI tone (focused when it opens, prefilled, at most AI_CONVERSATION_TITLE_MAX characters), a Cancel button and a Save button that is the SaveButton (idle, saving with its spinner only after a pause, done with a drawn check). Save writes the name through useRenameAiConversation (an empty one resets it, core's rule); a failure draws the generic error and the sheet stays open; on success the check is drawn, then the sheet closes and the title flashes. The form resets once the close has ended.
import { AI_CONVERSATION_TITLE_MAX, type AiConversationListItem } from "@beatly/core";
import { spacing } from "@beatly/ui";
import { Button, ErrorText, Input, SaveButton, Sheet, Text } from "@beatly/ui/native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { useT } from "../../adapters/i18n.ts";
import { useWindowInsets } from "../../providers/WindowInsetsProvider.tsx";
import { useRenameAiConversation } from "../../queries/useAiHistory.ts";
import { useReduceMotion } from "../player/useReduceMotion.ts";

interface RenameSheetProps {
  visible: boolean;
  item: AiConversationListItem;
  onClose: () => void;
  onClosed: () => void;
  // The name was saved and the check drawn: the sheet is about to close.
  onSaved: (id: number) => void;
}

export function RenameSheet({ visible, item, onClose, onClosed, onSaved }: RenameSheetProps) {
  const t = useT("aiChat");
  const tc = useT("common");
  const reduceMotion = useReduceMotion();
  const insets = useWindowInsets();
  const rename = useRenameAiConversation();
  const [name, setName] = useState(item.title);

  const state = rename.isPending ? "saving" : rename.isSuccess ? "done" : "idle";

  return (
    <Sheet
      reduceMotion={reduceMotion}
      visible={visible}
      onClose={onClose}
      onClosed={() => {
        rename.reset();
        onClosed();
      }}
      closeLabel={t("close")}
      bottomInset={insets.bottom}
    >
      <View style={styles.form} testID="ai-rename-sheet">
        <Text variant="section">{t("history.rename.title")}</Text>
        <Input
          reduceMotion={reduceMotion}
          label={t("history.rename.field")}
          value={name}
          onChangeText={setName}
          tone="ai"
          autoFocus
          maxLength={AI_CONVERSATION_TITLE_MAX}
          autoCapitalize="sentences"
        />
        {rename.isError ? (
          <ErrorText message={tc("error.generic")} attempt={rename.submittedAt} />
        ) : null}
        <View style={styles.actions}>
          <Button variant="secondary" fill label={t("history.rename.cancel")} onPress={onClose} />
          <SaveButton
            label={t("history.rename.save")}
            doneLabel={t("history.rename.saved")}
            state={state}
            reduceMotion={reduceMotion}
            onPress={() => {
              rename.mutate({ id: item.id, title: name });
            }}
            onDone={() => {
              onSaved(item.id);
              onClose();
            }}
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  actions: { flexDirection: "row", gap: spacing.sm },
});
