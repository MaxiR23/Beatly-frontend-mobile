// INFO: the sheet that chooses the model: the text models the stored key enables, asked of its AI each time it opens, the recommended one first with its badge and the chosen one checked, a foot line that every model gets the same rules; loading, an error with retry, a key the AI no longer accepts, and the expected empty list are drawn. Choosing a model stores it and closes the sheet.
import type { AiModel } from "@beatly/core";
import { spacing } from "@beatly/ui";
import { ChoiceRow, ErrorText, LoadingState, Sheet, Text } from "@beatly/ui/native";
import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { useT } from "../../adapters/i18n.ts";
import { useWindowInsets } from "../../providers/WindowInsetsProvider.tsx";
import { queryFailure } from "../../queries/failureCause.ts";
import { useAiModels, useChooseAiModel } from "../../queries/useAiKey.ts";
import { FailureState } from "../failure/FailureState.tsx";
import { useReduceMotion } from "../player/useReduceMotion.ts";

interface ModelSheetProps {
  visible: boolean;
  onClose: () => void;
  onClosed: () => void;
}

export function ModelSheet({ visible, onClose, onClosed }: ModelSheetProps) {
  const t = useT("settings");
  const reduceMotion = useReduceMotion();
  const insets = useWindowInsets();
  return (
    <Sheet
      reduceMotion={reduceMotion}
      visible={visible}
      onClosed={onClosed}
      onClose={onClose}
      closeLabel={t("ai.modelSheet.close")}
      bottomInset={insets.bottom}
      topInset={insets.top}
    >
      <ModelBody onClose={onClose} />
    </Sheet>
  );
}

function ModelBody({ onClose }: Pick<ModelSheetProps, "onClose">) {
  const t = useT("settings");
  const tc = useT("common");
  // The sheet is mounted only while open, so the list is asked when it opens.
  const models = useAiModels(true);
  const choose = useChooseAiModel();
  const [failedAt, setFailedAt] = useState<number | undefined>(undefined);

  const pick = (model: AiModel) => {
    if (choose.isPending) return;
    choose.mutate(model, {
      onSuccess: onClose,
      onError: () => {
        setFailedAt(Date.now());
      },
    });
  };

  const failure = queryFailure(models);
  let list: ReactNode;
  if (failure !== null) {
    list = (
      <FailureState
        cause={failure}
        onRetry={() => {
          void models.refetch();
        }}
      />
    );
  } else if (!models.isSuccess) {
    list = <LoadingState label={tc("loading")} />;
  } else if (models.data.kind === "invalid") {
    list = <ErrorText message={t("ai.invalid")} icon />;
  } else if (models.data.kind !== "success") {
    list = <ErrorText message={tc("error.generic")} icon />;
  } else if (models.data.data.models.length === 0) {
    list = (
      <Text variant="body" tone="secondary">
        {t("ai.modelSheet.empty")}
      </Text>
    );
  } else {
    const { models: items, recommendedId, chosenId } = models.data.data;
    list = (
      <ScrollView style={styles.list} testID="ai-model-list">
        <View accessibilityRole="radiogroup">
          {items.map((model) => (
            <ChoiceRow
              key={model.id}
              title={model.name}
              {...(model.id === recommendedId ? { badge: t("ai.recommended") } : {})}
              selected={model.id === chosenId}
              disabled={choose.isPending}
              onPress={() => {
                pick(model);
              }}
              testID={`ai-model-${model.id}`}
            />
          ))}
        </View>
      </ScrollView>
    );
  }

  return (
    <View style={styles.body}>
      <View style={styles.header}>
        <Text variant="subtitle">{t("ai.modelSheet.title")}</Text>
        <Text variant="meta" tone="secondary">
          {t("ai.modelSheet.subtitle")}
        </Text>
      </View>
      {list}
      {failedAt !== undefined ? (
        <ErrorText message={tc("error.generic")} attempt={failedAt} icon />
      ) : null}
      <Text variant="meta" tone="secondary">
        {t("ai.modelSheet.footer")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flexShrink: 1, gap: spacing.md },
  header: { gap: spacing.xxs },
  list: { flexShrink: 1 },
});
