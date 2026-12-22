// INFO: the result card of an AI playlist in the chat, at the full width of its container: the intro line as plain text above the card, on the background (outside the card, its halo and its pressable), then the card on color.surface.raised with a color.surface.border hairline (border.width) and radius.lg on every corner: a row with the cover and, beside it, the title over its meta line (secondary), then two buttons side by side, play (primary) and save (secondary; a spinner while saving, its saved label and disabled once saved), an error slot under them and, after a hairline divider, a footer slot. With onOpen, the card opens something: the summary row (cover, title and meta) is one pressable, the button read by the title, and the intro, the play and save buttons, the error and the footer are never inside it, so a touch on a button (the disabled Saved included, which does not take the touch) never opens the card. Without onOpen it is as plain as before. With halo, once at mount (read once, a later flip never stops or replays it) the card glows (Respira): after motion.aiChat.halo.delay ms, over motion.aiChat.halo.duration, a color.ai.halo glow of shadow.aiHalo.blurRadius behind the card and a color.ai.focus border over its own both rise to their peak at motion.aiChat.halo.peakAt of the run and fade to nothing, on the native driver; the layers take no touch and nothing clips them. Under reduce motion nothing is drawn or run. It receives text, the cover and callbacks; it never fetches.
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, View } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";
import { radius } from "../tokens/radius.ts";
import { shadow } from "../tokens/shadow.ts";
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
  // The glow of a new card (Respira); read once at mount.
  halo?: boolean;
  reduceMotion?: boolean;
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
  halo = false,
  reduceMotion = false,
  testID,
}: AiPlaylistCardProps) {
  const [glow] = useState(() => halo);
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!glow || reduceMotion) return;
    const run = Animated.timing(pulse, {
      toValue: 1,
      delay: motion.aiChat.halo.delay,
      duration: motion.aiChat.halo.duration,
      easing: Easing.bezier(...motion.aiChat.halo.easing),
      useNativeDriver: true,
    });
    run.start();
    return () => {
      run.stop();
    };
  }, [glow, reduceMotion, pulse]);
  const glowing = glow && !reduceMotion;
  const opacity = pulse.interpolate({
    inputRange: [0, motion.aiChat.halo.peakAt, 1],
    outputRange: [0, 1, 0],
  });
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
  const press = pressFeedback({ soft: true });
  return (
    <View style={styles.block}>
      <Text>{intro}</Text>
      <View>
        {glowing ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.layer, styles.halo, { opacity }]}
            testID="ai-playlist-card-halo"
          />
        ) : null}
        <View style={styles.card} testID={testID}>
          {onOpen !== undefined ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={title}
              android_ripple={press.android_ripple}
              onPress={onOpen}
              style={({ pressed }) => [styles.summary, press.style(pressed)]}
              testID="ai-playlist-card-open"
            >
              {summary}
            </Pressable>
          ) : (
            <View style={styles.summary}>{summary}</View>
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
        {glowing ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.layer, styles.focus, { opacity }]}
            testID="ai-playlist-card-focus"
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { alignSelf: "stretch", gap: spacing.sm },
  card: {
    padding: spacing.md,
    gap: spacing.md,
    borderRadius: radius.lg,
    borderWidth: border.width,
    borderColor: color.surface.border,
    backgroundColor: color.surface.raised,
  },
  layer: { ...StyleSheet.absoluteFill, borderRadius: radius.lg },
  halo: {
    boxShadow: [
      { offsetX: 0, offsetY: 0, blurRadius: shadow.aiHalo.blurRadius, color: color.ai.halo },
    ],
  },
  focus: { borderWidth: border.width, borderColor: color.ai.focus },
  summary: { flexDirection: "row", alignItems: "center", gap: layout.gap },
  text: { flex: 1, gap: spacing.xxs },
  buttons: { flexDirection: "row", gap: spacing.sm },
  divider: { height: border.width, backgroundColor: color.overlay.subtle },
});
