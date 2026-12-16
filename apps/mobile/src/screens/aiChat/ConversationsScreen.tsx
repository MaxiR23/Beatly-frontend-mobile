// INFO: Conversaciones, the full list of the AI conversations, drawn inside the chat's SlidePanel: a header (a back arrow at the start, the title centered and announced when it changes, and "Listo" at the end while selecting), the conversations grouped by core's groupAiConversations (Fijadas, Hoy, Ayer, Esta semana, Antes; the group titles and the dates follow the day, also across midnight) as ConversationRows in one flat list keyed by id, so a row that is pinned moves to Fijadas as the same instance and plays its pin pop and arrival, with the open conversation marked and an options button on each row. Loading, the expected empty (also when every conversation is pending deletion) and the failed read with its retry are drawn. A press opens the conversation once this has closed; a long press starts the selection, where a press toggles, the title counts the chosen ones (announced), and a bar with Fijar or Desfijar (Desfijar when every chosen one is pinned) and "Eliminar N" (an error fill) rises. The rows pending deletion collapse; a group collapses with its last row.
import type { AiConversationListItem } from "@beatly/core";
import { groupAiConversations } from "@beatly/core";
import { color, spacing } from "@beatly/ui";
import {
  ActionBar,
  Button,
  Collapse,
  ConversationRow,
  EmptyState,
  IconButton,
  Link,
  LiveTitle,
  LoadingState,
  Text,
} from "@beatly/ui/native";
import { ScrollView, StyleSheet, View } from "react-native";

import { layout } from "@beatly/ui";
import { useT } from "../../adapters/i18n.ts";
import { queryFailure } from "../../queries/failureCause.ts";
import { useAiConversations } from "../../queries/useAiHistory.ts";
import { useWindowInsets } from "../../providers/WindowInsetsProvider.tsx";
import { FailureState } from "../failure/FailureState.tsx";
import { useReduceMotion } from "../player/useReduceMotion.ts";
import { ConversationMenuButton } from "./ConversationMenuButton.tsx";
import { conversationMeta } from "./conversationMeta.ts";
import type { ConversationOptionKey } from "./conversationOptions.ts";
import { useDayTick } from "./useDayTick.ts";

interface ConversationsScreenProps {
  currentId: number | null;
  pendingIds: readonly number[];
  selection: readonly number[] | null;
  flashes: Readonly<Record<number, number>>;
  onBack: () => void;
  onPick: (id: number) => void;
  onStartSelection: (id: number) => void;
  onToggleSelection: (id: number) => void;
  onEndSelection: () => void;
  onOption: (key: ConversationOptionKey, item: AiConversationListItem) => void;
  onOpenOptions: (item: AiConversationListItem) => void;
  onSetPinned: (ids: readonly number[], pinned: boolean) => void;
  onRemove: (ids: readonly number[]) => void;
}

const GROUPS = ["pinned", "today", "yesterday", "thisWeek", "before"] as const;

export function ConversationsScreen({
  currentId,
  pendingIds,
  selection,
  flashes,
  onBack,
  onPick,
  onStartSelection,
  onToggleSelection,
  onEndSelection,
  onOption,
  onOpenOptions,
  onSetPinned,
  onRemove,
}: ConversationsScreenProps) {
  const t = useT("aiChat");
  const tc = useT("common");
  const insets = useWindowInsets();
  const reduceMotion = useReduceMotion();
  const list = useAiConversations();
  const now = useDayTick();
  const items = list.data ?? [];
  const groups = groupAiConversations(items, now);
  const allPending = items.every((item) => pendingIds.includes(item.id));
  const failure = queryFailure(list);
  const chosen = selection ?? [];
  const chosenItems = items.filter((item) => chosen.includes(item.id));
  const unpinning = chosenItems.length > 0 && chosenItems.every((item) => item.pinned);
  const selecting = selection !== null;

  const title = selecting
    ? chosen.length === 0
      ? t("history.selection.none")
      : t("history.selection.count", { count: chosen.length })
    : t("history.title");

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]} testID="ai-conversations">
      <View style={styles.header}>
        <View style={styles.side}>
          <IconButton icon="back" accessibilityLabel={t("history.back")} onPress={onBack} />
        </View>
        <View style={styles.title}>
          <LiveTitle text={title} />
        </View>
        <View style={[styles.side, styles.end]}>
          {selecting ? (
            <Text>
              <Link label={t("history.selection.done")} onPress={onEndSelection} />
            </Text>
          ) : null}
        </View>
      </View>

      {list.isPending ? (
        <LoadingState label={tc("loading")} />
      ) : failure !== null ? (
        <FailureState
          cause={failure}
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : items.length === 0 || allPending ? (
        <EmptyState icon="clock" message={t("history.empty")} />
      ) : (
        <ScrollView contentContainerStyle={styles.list} testID="ai-conversations-list">
          {/* One flat list keyed by id: a row that moves to Fijadas stays the same instance, so its pin pop and arrival play. */}
          {GROUPS.flatMap((group) => {
            const rows = groups[group];
            if (rows.length === 0) return [];
            return [
              <Collapse
                key={`group-${group}`}
                collapsed={rows.every((row) => pendingIds.includes(row.id))}
                reduceMotion={reduceMotion}
                testID={`ai-group-${group}`}
              >
                <View style={styles.groupTitle}>
                  <Text variant="rowTitle" tone="tertiary">
                    {t(`history.groups.${group}`)}
                  </Text>
                </View>
              </Collapse>,
              ...rows.map((item) => {
                const { meta, label } = conversationMeta(item, now, t, group === "pinned");
                return (
                  <Collapse
                    key={item.id}
                    collapsed={pendingIds.includes(item.id)}
                    reduceMotion={reduceMotion}
                    testID={`ai-collapse-${String(item.id)}`}
                  >
                    <ConversationRow
                      title={item.title}
                      meta={meta}
                      icon={item.kind === "playlist" ? "listMusic" : "circleHelp"}
                      pinned={item.pinned}
                      current={item.id === currentId}
                      selecting={selecting}
                      selected={chosen.includes(item.id)}
                      accessibilityLabel={label}
                      selectLabel={t("history.selection.select")}
                      flash={flashes[item.id]}
                      reduceMotion={reduceMotion}
                      testID={`ai-conversation-${String(item.id)}`}
                      onPress={() => {
                        if (selecting) onToggleSelection(item.id);
                        else onPick(item.id);
                      }}
                      onLongPress={() => {
                        if (selecting) onToggleSelection(item.id);
                        else onStartSelection(item.id);
                      }}
                      trailing={
                        <ConversationMenuButton
                          item={item}
                          onSelect={onOption}
                          onOpenSheet={onOpenOptions}
                        />
                      }
                    />
                  </Collapse>
                );
              }),
            ];
          })}
        </ScrollView>
      )}

      {selecting ? (
        <ActionBar reduceMotion={reduceMotion} bottomInset={insets.bottom}>
          <Button
            variant="secondary"
            fill
            icon="pin"
            label={t(unpinning ? "history.actions.unpin" : "history.actions.pin")}
            disabled={chosen.length === 0}
            onPress={() => {
              onSetPinned(chosen, !unpinning);
            }}
          />
          <Button
            variant="destructiveFill"
            fill
            label={
              chosen.length === 0
                ? t("history.selection.delete")
                : t("history.selection.deleteCount", { count: chosen.length })
            }
            disabled={chosen.length === 0}
            onPress={() => {
              onRemove(chosen);
            }}
          />
        </ActionBar>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface.base },
  header: {
    height: layout.controlHeight,
    paddingHorizontal: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
  },
  side: { width: 2 * layout.controlHeight, flexDirection: "row" },
  end: { justifyContent: "flex-end", alignItems: "center", paddingEnd: spacing.sm },
  title: { flex: 1 },
  list: { padding: spacing.sm },
  groupTitle: {
    paddingTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xs,
  },
});
