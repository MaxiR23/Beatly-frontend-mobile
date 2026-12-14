// INFO: the settings screen: the Artificial intelligence section with its explaining line, the provider, and the user's own API key (none, verifying, active with the last four characters, not valid, could not verify), its lock notice and how to get a key; the key's status read from the device, with loading and an error with retry.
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
import { Alert, Linking, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useT } from "../../adapters/i18n.ts";
import { useCore } from "../../providers/CoreProvider.tsx";
import { queryFailure } from "../../queries/failureCause.ts";
import { useAiKeyStatus, useRemoveAiKey, useSaveAiKey } from "../../queries/useAiKey.ts";
import { FailureState } from "../failure/FailureState.tsx";
import { useReduceMotion } from "../player/useReduceMotion.ts";
import { useTabBarClearance } from "../player/useTabBarClearance.ts";

const providerKey = { claude: "ai.providers.claude" } as const;

export function SettingsScreen() {
  const t = useT("settings");
  const tc = useT("common");
  const router = useRouter();
  const tabBarClearance = useTabBarClearance();
  const reduceMotion = useReduceMotion();
  const {
    aiKey: { provider },
    log,
  } = useCore();
  const status = useAiKeyStatus();
  const saving = useSaveAiKey();
  const remove = useRemoveAiKey();
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [deleteFailedAt, setDeleteFailedAt] = useState<number | undefined>(undefined);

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

  const openKeysPage = () => {
    Linking.openURL(provider.keysPageUrl).catch(() => {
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
          <View style={styles.provider}>
            <Text variant="body">{t("ai.provider")}</Text>
            <Text variant="body" tone="secondary">
              {t(providerKey[provider.id])}
            </Text>
          </View>
          <View style={styles.divider} />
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
                <Link label={t("ai.howToGet")} tone="secondary" onPress={openKeysPage} />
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
  provider: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  divider: { height: border.width, backgroundColor: color.surface.border },
  keyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  keyText: { gap: spacing.xxs },
  mark: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  noticeText: { flex: 1 },
  actions: { flexDirection: "row", gap: spacing.md },
  capabilities: { gap: spacing.lg },
  capability: { flexDirection: "row", alignItems: "flex-start", gap: layout.gap },
  capabilityText: { flex: 1, gap: spacing.xxs },
});
