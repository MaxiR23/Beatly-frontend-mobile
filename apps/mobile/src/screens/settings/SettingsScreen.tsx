// INFO: the settings screen: the Artificial intelligence section with its explaining line, the chosen AI (a row that opens the sheet to choose it) and, when a key is active, its model (a row that opens the sheet to choose it), and the user's own API key (none, verifying, active with the last four characters, not valid, could not verify), its lock notice and how to get a key; the key's status read from the device, with loading and an error with retry; and, below, the AI history on the phone: its conversation count and space used (loading, empty, with data, or a read error with retry) and Delete history, which asks for confirmation (a failed delete draws the generic error).
import type { AiProviderId } from "@beatly/core";
import { border, color, layout, spacing } from "@beatly/ui";
import {
  Button,
  Card,
  ErrorText,
  Icon,
  IconButton,
  Input,
  Link,
  LoadingState,
  Text,
} from "@beatly/ui/native";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useT } from "../../adapters/i18n.ts";
import { useCore } from "../../providers/CoreProvider.tsx";
import { queryFailure } from "../../queries/failureCause.ts";
import { useAiHistoryUsage, useClearAiHistory } from "../../queries/useAiHistory.ts";
import { useAiKeyStatus, useRemoveAiKey, useSaveAiKey } from "../../queries/useAiKey.ts";
import { FailureState } from "../failure/FailureState.tsx";
import { useReduceMotion } from "../player/useReduceMotion.ts";
import { useTabBarClearance } from "../player/useTabBarClearance.ts";
import { useSheetPresence } from "../trackMenu/useSheetPresence.ts";
import { historySummary } from "./historySize.ts";
import { ModelSheet } from "./ModelSheet.tsx";
import { ProviderSheet } from "./ProviderSheet.tsx";

export function SettingsScreen() {
  const t = useT("settings");
  const tc = useT("common");
  const router = useRouter();
  const tabBarClearance = useTabBarClearance();
  const reduceMotion = useReduceMotion();
  const { aiKey, log } = useCore();
  const status = useAiKeyStatus();
  const saving = useSaveAiKey();
  const remove = useRemoveAiKey();
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [deleteFailedAt, setDeleteFailedAt] = useState<number | undefined>(undefined);
  const usage = useAiHistoryUsage();
  const clearHistory = useClearAiHistory();
  const [historyDeleteFailedAt, setHistoryDeleteFailedAt] = useState<number | undefined>(undefined);
  const providerSheet = useSheetPresence<true>();
  const modelSheet = useSheetPresence<true>();

  function goBack() {
    // A deep link has nothing to go back to, so it lands on home.
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  const confirmDelete = () => {
    Alert.alert(t("ai.confirmDelete.title"), t("ai.confirmDelete.message"), [
      { text: t("ai.confirmDelete.cancel"), style: "cancel" },
      {
        text: t("ai.confirmDelete.confirm"),
        style: "destructive",
        onPress: () => {
          if (remove.isPending) return;
          remove.mutate(undefined, {
            onSuccess: () => {
              setEditing(false);
              setDraft("");
              setDeleteFailedAt(undefined);
            },
            onError: () => {
              setDeleteFailedAt(Date.now());
            },
          });
        },
      },
    ]);
  };

  const confirmDeleteHistory = () => {
    Alert.alert(t("ai.history.confirmDelete.title"), t("ai.history.confirmDelete.message"), [
      { text: t("ai.history.confirmDelete.cancel"), style: "cancel" },
      {
        text: t("ai.history.confirmDelete.confirm"),
        style: "destructive",
        onPress: () => {
          if (clearHistory.isPending) return;
          clearHistory.mutate(undefined, {
            onSuccess: () => {
              setHistoryDeleteFailedAt(undefined);
            },
            onError: () => {
              setHistoryDeleteFailedAt(Date.now());
            },
          });
        },
      },
    ]);
  };

  const openKeysPage = (provider: AiProviderId) => {
    Linking.openURL(aiKey.keysPageUrl(provider)).catch(() => {
      log.warn("settings.keys_page_unopened");
    });
  };

  const failure = queryFailure(status);
  let body;
  if (failure !== null) {
    body = (
      <FailureState
        cause={failure}
        onRetry={() => {
          void status.refetch();
        }}
      />
    );
  } else if (status.data === undefined) {
    body = <LoadingState label={tc("loading")} />;
  } else {
    const current = status.data;
    const active = current.kind === "active" && !editing ? current : null;
    const outcome = saving.outcome;
    const summary = usage.data === undefined ? null : historySummary(usage.data, t);
    const hasHistory = usage.data !== undefined && usage.data.conversations > 0;
    body = (
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: tabBarClearance }]}
      >
        <Text variant="label" tone="secondary">
          {t("ai.title")}
        </Text>
        {active === null ? <Text variant="body">{t("ai.intro")}</Text> : null}
        <Card>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("ai.providerRowLabel", {
              name: t(`ai.providers.${current.provider}`),
            })}
            onPress={() => {
              providerSheet.show(true);
            }}
            style={styles.provider}
            testID="settings-ai-provider"
          >
            <Text variant="body">{t("ai.provider")}</Text>
            <View style={styles.value}>
              <Text variant="body" tone="secondary">
                {t(`ai.providers.${current.provider}`)}
              </Text>
              <Icon name="chevronRight" size="sm" tone="tertiary" />
            </View>
          </Pressable>
          <View style={styles.divider} />
          {active !== null ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("ai.modelRowLabel", {
                  name: active.model?.name ?? t("ai.model"),
                })}
                onPress={() => {
                  modelSheet.show(true);
                }}
                style={styles.provider}
                testID="settings-ai-model"
              >
                <View style={styles.modelText}>
                  <Text variant="body">{t("ai.model")}</Text>
                  {active.recommended ? (
                    <Text variant="meta" tone="ai">
                      {t("ai.recommended")}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.value}>
                  {active.model !== null ? (
                    <Text variant="body" tone="secondary">
                      {active.model.name}
                    </Text>
                  ) : null}
                  <Icon name="chevronRight" size="sm" tone="tertiary" />
                </View>
              </Pressable>
              <View style={styles.divider} />
            </>
          ) : null}
          {active === null ? (
            <>
              <Input
                label={t("ai.keyLabel")}
                placeholder={t("ai.keyPlaceholder")}
                value={draft}
                onChangeText={(text) => {
                  setDraft(text);
                  saving.reset();
                }}
                secureTextEntry
                autoCorrect={false}
                autoComplete="off"
                textContentType="none"
                autoCapitalize="none"
                reduceMotion={reduceMotion}
                disabled={saving.pending}
                errorIcon
                {...(outcome?.kind === "invalid" ? { error: t("ai.invalid") } : {})}
                errorAttempt={saving.submittedAt}
              />
              {outcome?.kind === "could_not_verify" ? (
                <ErrorText message={t("ai.unverified")} attempt={saving.submittedAt} icon />
              ) : null}
              {outcome?.kind === "storage_failure" ? (
                <ErrorText message={tc("error.generic")} attempt={saving.submittedAt} icon />
              ) : null}
            </>
          ) : (
            <View style={styles.keyRow}>
              <View
                accessible
                accessibilityLabel={t("ai.keyEndingLabel", { lastFour: active.lastFour })}
                style={styles.keyText}
              >
                <Text variant="label" tone="secondary">
                  {t("ai.keyLabel")}
                </Text>
                <Text variant="body">{t("ai.keyEnding", { lastFour: active.lastFour })}</Text>
              </View>
              <View style={styles.mark} testID="settings-ai-active">
                <Icon name="check" size="sm" tone="success" />
                <Text variant="rowTitle" tone="success">
                  {t("ai.active")}
                </Text>
              </View>
            </View>
          )}
        </Card>
        {active === null ? (
          <>
            <View style={styles.notice}>
              <Icon name="lock" size="sm" tone="secondary" />
              <View style={styles.noticeText}>
                <Text variant="meta" tone="secondary">
                  {t("ai.notice")}
                </Text>
              </View>
            </View>
            <Button
              variant="primary"
              shape="field"
              label={t("ai.save")}
              loadingLabel={t("ai.verifying")}
              loading={saving.pending}
              onPress={() => {
                void (async () => {
                  const result = await saving.save(draft);
                  if (result?.kind === "saved") {
                    setDraft("");
                    setEditing(false);
                  }
                })();
              }}
            />
            {saving.pending ? null : (
              <Text variant="body" align="center">
                <Link
                  label={t("ai.howToGet")}
                  tone="secondary"
                  onPress={() => {
                    openKeysPage(current.provider);
                  }}
                />
              </Text>
            )}
          </>
        ) : (
          <>
            <View style={styles.actions}>
              <Button
                variant="secondary"
                shape="field"
                fill
                label={t("ai.change")}
                onPress={() => {
                  setEditing(true);
                  saving.reset();
                }}
              />
              <Button
                variant="destructive"
                shape="field"
                fill
                label={t("ai.delete")}
                loading={remove.isPending}
                onPress={confirmDelete}
              />
            </View>
            {deleteFailedAt !== undefined ? (
              <ErrorText message={tc("error.generic")} attempt={deleteFailedAt} icon />
            ) : null}
            <View accessible testID="settings-ai-capabilities" style={styles.capabilities}>
              <Text variant="label" tone="secondary">
                {t("ai.capabilities.title")}
              </Text>
              <View style={styles.capability}>
                <Icon name="listMusic" size="md" tone="secondary" />
                <View style={styles.capabilityText}>
                  <Text variant="rowTitle">{t("ai.capabilities.playlist.title")}</Text>
                  <Text variant="meta" tone="secondary">
                    {t("ai.capabilities.playlist.subtitle")}
                  </Text>
                </View>
              </View>
              <View style={styles.capability}>
                <Icon name="circleHelp" size="md" tone="secondary" />
                <View style={styles.capabilityText}>
                  <Text variant="rowTitle">{t("ai.capabilities.song.title")}</Text>
                  <Text variant="meta" tone="secondary">
                    {t("ai.capabilities.song.subtitle")}
                  </Text>
                </View>
              </View>
              <Text variant="meta" tone="secondary">
                {t("ai.capabilities.musicOnly")}
              </Text>
            </View>
          </>
        )}
        <View style={styles.history} testID="settings-ai-history">
          <Card>
            <View
              accessible
              accessibilityLabel={
                summary === null
                  ? t("ai.history.title")
                  : t("ai.history.rowLabel", {
                      summary: hasHistory ? summary : t("ai.history.empty"),
                    })
              }
              style={styles.provider}
            >
              <Text variant="body">{t("ai.history.title")}</Text>
              {summary === null ? null : (
                <Text variant="body" tone="secondary">
                  {hasHistory ? summary : t("ai.history.empty")}
                </Text>
              )}
            </View>
            {usage.isError ? (
              <>
                <ErrorText message={tc("error.generic")} icon />
                <Text variant="body">
                  <Link
                    label={tc("retry")}
                    onPress={() => {
                      void usage.refetch();
                    }}
                  />
                </Text>
              </>
            ) : null}
          </Card>
          {hasHistory ? (
            <Button
              variant="destructive"
              shape="field"
              label={t("ai.history.delete")}
              loading={clearHistory.isPending}
              onPress={confirmDeleteHistory}
            />
          ) : null}
          {historyDeleteFailedAt !== undefined ? (
            <ErrorText message={tc("error.generic")} attempt={historyDeleteFailedAt} icon />
          ) : null}
        </View>
      </ScrollView>
    );
  }

  return (
    <SafeAreaView testID="settings" edges={["top"]} style={styles.screen}>
      <View style={styles.header}>
        <IconButton icon="back" accessibilityLabel={t("back")} onPress={goBack} />
        <Text variant="title" numberOfLines={1}>
          {t("title")}
        </Text>
      </View>
      {body}
      {providerSheet.current !== null && status.data !== undefined ? (
        <ProviderSheet
          visible={providerSheet.visible}
          selected={status.data.provider}
          onClose={providerSheet.hide}
          onClosed={providerSheet.closed}
          onChosen={() => {
            setEditing(false);
            setDraft("");
            setDeleteFailedAt(undefined);
            saving.reset();
          }}
        />
      ) : null}
      {modelSheet.current !== null ? (
        <ModelSheet
          visible={modelSheet.visible}
          onClose={modelSheet.hide}
          onClosed={modelSheet.closed}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface.base },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: layout.gutter,
    paddingVertical: spacing.sm,
  },
  content: { paddingHorizontal: layout.gutter, gap: spacing.xl },
  provider: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: layout.controlHeight,
  },
  value: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  modelText: { gap: spacing.xxs },
  divider: { height: border.width, backgroundColor: color.surface.border },
  keyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  keyText: { gap: spacing.xxs },
  mark: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  noticeText: { flex: 1 },
  history: { gap: spacing.md },
  actions: { flexDirection: "row", gap: spacing.md },
  capabilities: { gap: spacing.lg },
  capability: { flexDirection: "row", alignItems: "flex-start", gap: layout.gap },
  capabilityText: { flex: 1, gap: spacing.xxs },
});
