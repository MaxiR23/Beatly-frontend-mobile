// INFO: the sheet asked when the AI chat closes, at most once a local day and only after at least one AI answer: "How did Early Beta go?" with three mood tiles (good, so-so, bad), an optional comment of at most 500 characters, "Not now" (closes without sending) and "Send", disabled until a mood is chosen. Send posts the mood, the comment, the AI, the model and the user's last request, with the songs requested and found of the session's last resolved playlist when there was one, then draws a thanks for a moment and closes; a failed send shows nothing. The backdrop and the system back close it like "Not now". onClosed is when the sheet is gone, and the chat closes then.
import { AI_FEEDBACK_LIMITS, type AiFeedbackMood } from "@beatly/core";
import { motion, spacing } from "@beatly/ui";
import { Button, ChoiceTile, Icon, Input, Sheet, Text } from "@beatly/ui/native";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useT } from "../../adapters/i18n.ts";
import { useWindowInsets } from "../../providers/WindowInsetsProvider.tsx";
import type { AiPlaylistOrigin } from "../../queries/useAiChat.ts";
import { useSendAiFeedback } from "../../queries/useAiFeedback.ts";
import { useReduceMotion } from "../player/useReduceMotion.ts";

const MOODS = [
  { mood: "good", icon: "smile" },
  { mood: "meh", icon: "meh" },
  { mood: "bad", icon: "frown" },
] as const satisfies readonly { mood: AiFeedbackMood; icon: string }[];

interface SessionFeedbackSheetProps {
  visible: boolean;
  onClose: () => void;
  onClosed: () => void;
  // What the session's last reply came from: the user's request, the AI and the model.
  origin: AiPlaylistOrigin;
  // The songs requested and found of the session's last resolved playlist; null when there was none.
  amounts: { requested: number; found: number } | null;
}

export function SessionFeedbackSheet({
  visible,
  onClose,
  onClosed,
  origin,
  amounts,
}: SessionFeedbackSheetProps) {
  const t = useT("aiChat");
  const reduceMotion = useReduceMotion();
  const insets = useWindowInsets();
  return (
    <Sheet
      reduceMotion={reduceMotion}
      visible={visible}
      onClosed={onClosed}
      onClose={onClose}
      closeLabel={t("session.close")}
      bottomInset={insets.bottom}
      topInset={insets.top}
    >
      <SessionBody onClose={onClose} origin={origin} amounts={amounts} />
    </Sheet>
  );
}

function SessionBody({
  onClose,
  origin,
  amounts,
}: Pick<SessionFeedbackSheetProps, "onClose" | "origin" | "amounts">) {
  const t = useT("aiChat");
  const reduceMotion = useReduceMotion();
  const { send } = useSendAiFeedback();
  const [mood, setMood] = useState<AiFeedbackMood | null>(null);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(onClose, motion.duration.notice);
    return () => {
      clearTimeout(timer);
    };
  }, [sent, onClose]);

  const submit = () => {
    if (mood === null || sent) return;
    send({
      kind: "session",
      mood,
      comment,
      provider: origin.provider,
      model: origin.model,
      prompt: origin.prompt,
      tracksRequested: amounts?.requested,
      tracksFound: amounts?.found,
    });
    setSent(true);
  };

  if (sent) {
    return (
      <View style={styles.done} testID="session-feedback-done">
        <Icon name="circleCheck" size="xl" tone="success" />
        <Text variant="section">{t("session.done")}</Text>
      </View>
    );
  }

  return (
    <View style={styles.body}>
      <View style={styles.header}>
        <Text variant="title">{t("session.title")}</Text>
        <Text tone="secondary">{t("session.subtitle")}</Text>
      </View>
      <View accessibilityRole="radiogroup" style={styles.moods}>
        {MOODS.map((item) => (
          <ChoiceTile
            key={item.mood}
            icon={item.icon}
            label={t(`session.moods.${item.mood}`)}
            selected={mood === item.mood}
            onPress={() => {
              setMood(item.mood);
            }}
            testID={`session-mood-${item.mood}`}
          />
        ))}
      </View>
      <Input
        label={t("session.comment")}
        placeholder={t("session.commentPlaceholder")}
        value={comment}
        onChangeText={setComment}
        multiline
        maxLength={AI_FEEDBACK_LIMITS.text}
        reduceMotion={reduceMotion}
      />
      <View style={styles.buttons}>
        <Button label={t("session.notNow")} onPress={onClose} variant="secondary" fill />
        <Button label={t("session.send")} onPress={submit} disabled={mood === null} fill />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg },
  header: { gap: spacing.xxs },
  moods: { flexDirection: "row", gap: spacing.sm },
  buttons: { flexDirection: "row", gap: spacing.sm },
  done: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xl },
});
