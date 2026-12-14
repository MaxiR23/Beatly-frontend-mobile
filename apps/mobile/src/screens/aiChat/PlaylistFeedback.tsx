// INFO: the feedback line in the footer of an AI playlist card: "Was this playlist useful?" with a thumbs up and a thumbs down; up sends at once, down asks what went wrong with four reasons (not what I asked, songs missing, songs that don't fit, other) and sends when one is chosen; then the thanks line, whatever the send answered, because a failed send shows nothing to the user. Each choice sends once with the user's request, the AI, the model, the songs requested and found and, when the playlist was already saved, its id; the feedback is not updated if it is saved later.
import type { AiFeedbackReason } from "@beatly/core";
import { spacing } from "@beatly/ui";
import { Chip, Icon, IconButton, Text } from "@beatly/ui/native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { useT } from "../../adapters/i18n.ts";
import type { AiPlaylistOrigin } from "../../queries/useAiChat.ts";
import { useSendAiFeedback } from "../../queries/useAiFeedback.ts";

const REASONS = [
  { value: "not_what_i_asked", key: "notWhatIAsked" },
  { value: "missing_songs", key: "missingSongs" },
  { value: "wrong_songs", key: "wrongSongs" },
  { value: "other", key: "other" },
] as const satisfies readonly { value: AiFeedbackReason; key: string }[];

interface PlaylistFeedbackProps {
  origin: AiPlaylistOrigin;
  tracksRequested: number;
  tracksFound: number;
  // The saved playlist's id, once the user saved it.
  savedPlaylistId: string | null;
}

export function PlaylistFeedback({
  origin,
  tracksRequested,
  tracksFound,
  savedPlaylistId,
}: PlaylistFeedbackProps) {
  const t = useT("aiChat");
  const { send } = useSendAiFeedback();
  const [step, setStep] = useState<"ask" | "reasons" | "done">("ask");

  const submit = (vote: "up" | "down", reason?: AiFeedbackReason) => {
    send({
      kind: "playlist",
      vote,
      reason,
      provider: origin.provider,
      model: origin.model,
      prompt: origin.prompt,
      tracksRequested,
      tracksFound,
      playlistId: savedPlaylistId ?? undefined,
    });
    setStep("done");
  };

  if (step === "done") {
    return (
      <View style={styles.thanks} testID="playlist-feedback-thanks">
        <Icon name="check" size="sm" tone="success" />
        <Text tone="secondary">{t("feedback.thanks")}</Text>
      </View>
    );
  }
  if (step === "reasons") {
    return (
      <View style={styles.reasons}>
        <Text tone="secondary">{t("feedback.whatFailed")}</Text>
        <View style={styles.chips}>
          {REASONS.map(({ value, key }) => (
            <Chip
              key={value}
              label={t(`feedback.reasons.${key}`)}
              selected={false}
              onPress={() => {
                submit("down", value);
              }}
            />
          ))}
        </View>
      </View>
    );
  }
  return (
    <View style={styles.ask}>
      <View style={styles.question}>
        <Text tone="secondary">{t("feedback.question")}</Text>
      </View>
      <IconButton
        icon="thumbsUp"
        accessibilityLabel={t("feedback.up")}
        onPress={() => {
          submit("up");
        }}
      />
      <IconButton
        icon="thumbsDown"
        accessibilityLabel={t("feedback.down")}
        onPress={() => {
          setStep("reasons");
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  ask: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  question: { flex: 1 },
  reasons: { gap: spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  thanks: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
});
