// INFO: the sheet that chooses the AI: one row per AI (Claude by Anthropic, ChatGPT by OpenAI, Gemini by Google, with no logos), the chosen one checked, and a foot notice that switching asks for that AI's key and deletes the previous one from this phone; choosing another AI removes the stored key and closes the sheet, and a failure draws the generic error and keeps it open.
import { AI_PROVIDERS, type AiProviderId } from "@beatly/core";
import { spacing } from "@beatly/ui";
import { ChoiceRow, ErrorText, Sheet, Text } from "@beatly/ui/native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { useT } from "../../adapters/i18n.ts";
import { useWindowInsets } from "../../providers/WindowInsetsProvider.tsx";
import { useChooseAiProvider } from "../../queries/useAiKey.ts";
import { useReduceMotion } from "../player/useReduceMotion.ts";

interface ProviderSheetProps {
  visible: boolean;
  onClose: () => void;
  onClosed: () => void;
  selected: AiProviderId;
  // Called once another AI is chosen, so the screen drops what it held for the previous one.
  onChosen: () => void;
}

export function ProviderSheet({
  visible,
  onClose,
  onClosed,
  selected,
  onChosen,
}: ProviderSheetProps) {
  const t = useT("settings");
  const reduceMotion = useReduceMotion();
  const insets = useWindowInsets();
  return (
    <Sheet
      reduceMotion={reduceMotion}
      visible={visible}
      onClosed={onClosed}
      onClose={onClose}
      closeLabel={t("ai.providerSheet.close")}
      bottomInset={insets.bottom}
      topInset={insets.top}
    >
      <ProviderBody selected={selected} onClose={onClose} onChosen={onChosen} />
    </Sheet>
  );
}

function ProviderBody({
  selected,
  onClose,
  onChosen,
}: Pick<ProviderSheetProps, "selected" | "onClose" | "onChosen">) {
  const t = useT("settings");
  const tc = useT("common");
  const choose = useChooseAiProvider();
  const [failedAt, setFailedAt] = useState<number | undefined>(undefined);

  const pick = (provider: AiProviderId) => {
    if (choose.isPending) return;
    if (provider === selected) {
      onClose();
      return;
    }
    choose.mutate(provider, {
      onSuccess: () => {
        onChosen();
        onClose();
      },
      onError: () => {
        setFailedAt(Date.now());
      },
    });
  };

  return (
    <View style={styles.body}>
      <View style={styles.header}>
        <Text variant="subtitle">{t("ai.providerSheet.title")}</Text>
        <Text variant="meta" tone="secondary">
          {t("ai.providerSheet.subtitle")}
        </Text>
      </View>
      <View accessibilityRole="radiogroup">
        {AI_PROVIDERS.map((provider) => (
          <ChoiceRow
            key={provider}
            title={t(`ai.providers.${provider}`)}
            subtitle={t(`ai.companies.${provider}`)}
            selected={provider === selected}
            disabled={choose.isPending}
            onPress={() => {
              pick(provider);
            }}
            testID={`ai-provider-${provider}`}
          />
        ))}
      </View>
      {failedAt !== undefined ? (
        <ErrorText message={tc("error.generic")} attempt={failedAt} icon />
      ) : null}
      <Text variant="meta" tone="secondary">
        {t("ai.providerSheet.notice")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md },
  header: { gap: spacing.xxs },
});
