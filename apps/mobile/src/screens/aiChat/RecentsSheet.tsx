// INFO: the Recientes sheet of the AI chat: the four most recently updated conversations (recentConversations, with the ones pending deletion left out), each a ConversationRow with its day in the meta and no options button or long press, a divider and "Ver todas", which opens Conversaciones. Loading, the expected empty ("no conversations yet") and the failed read with its retry are drawn; a row opens its conversation once the sheet has closed.
import { color, border, spacing } from "@beatly/ui";
import {
  ActionRow,
  ConversationRow,
  ErrorText,
  Link,
  LoadingState,
  Sheet,
  Text,
} from "@beatly/ui/native";
import { StyleSheet, View } from "react-native";

import { useT } from "../../adapters/i18n.ts";
import { useAiConversations } from "../../queries/useAiHistory.ts";
import { useWindowInsets } from "../../providers/WindowInsetsProvider.tsx";
import { useReduceMotion } from "../player/useReduceMotion.ts";
import { conversationMeta } from "./conversationMeta.ts";
import { recentConversations } from "./recentConversations.ts";
import { useDayTick } from "./useDayTick.ts";

interface RecentsSheetProps {
  visible: boolean;
  currentId: number | null;
  pendingIds: readonly number[];
  onClose: () => void;
  onClosed: () => void;
  onPick: (id: number) => void;
  onSeeAll: () => void;
}

export function RecentsSheet({
  visible,
  currentId,
  pendingIds,
  onClose,
  onClosed,
  onPick,
  onSeeAll,
}: RecentsSheetProps) {
  const t = useT("aiChat");
  const tc = useT("common");
  const insets = useWindowInsets();
  const reduceMotion = useReduceMotion();
  const conversations = useAiConversations();
  const now = useDayTick();
  const items = recentConversations(conversations.data ?? [], pendingIds);

  return (
    <Sheet
      reduceMotion={reduceMotion}
      visible={visible}
      onClose={onClose}
      onClosed={onClosed}
      closeLabel={t("close")}
      bottomInset={insets.bottom}
    >
      <View testID="ai-recents-sheet">
        <View style={styles.title}>
          <Text variant="section">{t("history.recents")}</Text>
        </View>
        {conversations.isPending ? (
          <LoadingState label={tc("loading")} />
        ) : conversations.isError ? (
          <View style={styles.message}>
            <ErrorText message={tc("error.generic")} />
            <Text>
              <Link
                label={tc("retry")}
                onPress={() => {
                  void conversations.refetch();
                }}
              />
            </Text>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.message}>
            <Text tone="secondary">{t("history.empty")}</Text>
          </View>
        ) : (
          items.map((item) => {
            const { meta, label } = conversationMeta(item, now, t, true);
            return (
              <ConversationRow
                key={item.id}
                title={item.title}
                meta={meta}
                icon={item.kind === "playlist" ? "listMusic" : "circleHelp"}
                pinned={item.pinned}
                current={item.id === currentId}
                selecting={false}
                selected={false}
                accessibilityLabel={label}
                selectLabel={t("history.selection.select")}
                onPress={() => {
                  onPick(item.id);
                }}
                reduceMotion={reduceMotion}
                testID={`ai-recent-${String(item.id)}`}
              />
            );
          })
        )}
        <View style={styles.divider} />
        <ActionRow icon="clock" chevron label={t("history.seeAll")} onPress={onSeeAll} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  message: { paddingHorizontal: spacing.md, paddingVertical: spacing.md, gap: spacing.xs },
  divider: {
    height: border.width,
    marginVertical: spacing.xs,
    marginHorizontal: spacing.md,
    backgroundColor: color.surface.border,
  },
});
