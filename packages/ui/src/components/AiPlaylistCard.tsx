// INFO: the result card of an AI playlist in the chat, an AI bubble of layout.aiResultShare width: the intro line, a row with the cover and, beside it, the title over its meta line (secondary), then two buttons side by side, play (primary) and save (secondary; a spinner while saving, its saved label and disabled once saved), an error slot under them and, after a hairline divider, a footer slot. With onOpen, the card opens something: the intro and the summary row (cover, title and meta) together are one pressable, the button read by the title, and the play and save buttons, the error and the footer are its siblings, never inside it, so a touch on a button (the disabled Saved included, which does not take the touch) never opens the card. Without onOpen it is as plain as before. It receives text, the cover and callbacks; it never fetches.
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { Button } from "./Button.tsx";
import { pressFeedback } from "./pressFeedback.ts";
import { Text } from "./Text.tsx";

interface AiPlaylistCardProps {
  intro: string;
  cover: ReactNode;
  title: string;
  meta: string;
  playLabel: string;
  onPlay: () => void;
  // Opens the playlist the card stands for; the card is not pressable without it.
  onOpen?: () => void;
  saveLabel: string;
  onSave: () => void;
  saving: boolean;
  saved: boolean;
  savedLabel: string;
  error?: ReactNode;
  footer?: ReactNode;
  testID?: string;
}

export function AiPlaylistCard({
  intro,
  cover,
  title,
  meta,
  playLabel,
  onPlay,
  onOpen,
  saveLabel,
  onSave,
  saving,
  saved,
  savedLabel,
  error,
  footer,
  testID,
}: AiPlaylistCardProps) {
  const summary = (
    <>
      {cover}
      <View style={styles.text}>
        <Text variant="section" numberOfLines={3}>
          {title}
        </Text>
        <Text variant="meta" tone="secondary">
          {meta}
        </Text>
      </View>
    </>
  );
  const press = pressFeedback();
  const top = (
    <>
      <Text>{intro}</Text>
      <View style={styles.summary}>{summary}</View>
    </>
  );
  return (
    <View style={styles.card} testID={testID}>
      {onOpen !== undefined ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title}
          android_ripple={press.android_ripple}
          onPress={onOpen}
          style={({ pressed }) => [styles.open, press.style(pressed)]}
          testID="ai-playlist-card-open"
        >
          {top}
        </Pressable>
      ) : (
        top
      )}
      <View style={styles.buttons}>
        <Button label={playLabel} onPress={onPlay} fill />
        <Button
          label={saved ? savedLabel : saveLabel}
          onPress={onSave}
          variant="secondary"
          loading={saving}
          disabled={saving || saved}
          fill
        />
      </View>
      {error}
      {footer !== undefined ? (
        <>
          <View style={styles.divider} testID="ai-playlist-card-divider" />
          {footer}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: "flex-start",
    width: `${String(layout.aiResultShare * 100)}%`,
    padding: spacing.md,
    gap: spacing.md,
    borderRadius: radius.lg,
    borderBottomLeftRadius: radius.xs,
    backgroundColor: color.surface.control,
  },
  open: { gap: spacing.md },
  summary: { flexDirection: "row", alignItems: "center", gap: layout.gap },
  text: { flex: 1, gap: spacing.xxs },
  buttons: { flexDirection: "row", gap: spacing.sm },
  divider: { height: border.width, backgroundColor: color.overlay.subtle },
});
