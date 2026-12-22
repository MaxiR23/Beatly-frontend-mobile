// INFO: a list row, pressable when given onPress: a cover at the start, a title and an optional secondary line; regular for songs, menu for the Android track menu header, medium for the library, large for an artist; an icon replaces the images with an accent tile and an AI cover replaces them with its drawing, always at rest; an unavailable row draws its texts disabled, is never pressable and is one element announced by its unavailable label; a trailing element sits after the pressable body, outside it; the press is the soft one of content, or with press="control" (a row that is not a song, an album, a playlist or an artist) the press of the controls; the current track draws the now playing bars over the cover, on a scrim.
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { color } from "../tokens/color.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { Cover, type AiCoverSpec } from "./Cover.tsx";
import type { IconName } from "./Icon.tsx";
import type { ImageTiers } from "./imageTier.ts";
import { NowPlayingBars } from "./NowPlayingBars.tsx";
import { Text } from "./Text.tsx";
import { pressFeedback } from "./pressFeedback.ts";

interface MediaRowProps {
  title: string;
  subtitle?: string | undefined;
  images: readonly ImageTiers[];
  shape: "square" | "round";
  size?: "regular" | "medium" | "large" | "menu";
  icon?: IconName | undefined;
  aiCover?: AiCoverSpec | undefined;
  available?: boolean;
  onPress?: (() => void) | undefined;
  // "control" for a row that is not content (an action, a report): it takes the press of the controls.
  press?: "content" | "control";
  // Read by a screen reader in place of the texts when the row is unavailable; the caller translates it.
  unavailableLabel?: string | undefined;
  // A control at the end of the row, a sibling of the pressable body so both are reachable.
  trailing?: ReactNode;
  // Draws the now playing bars; undefined for any other track.
  nowPlaying?: "playing" | "paused" | undefined;
  reduceMotion?: boolean;
  testID?: string;
}

export function MediaRow({
  title,
  subtitle,
  images,
  shape,
  size = "regular",
  icon,
  aiCover,
  available = true,
  onPress: onPressProp,
  press = "content",
  unavailableLabel,
  trailing,
  nowPlaying,
  reduceMotion = false,
  testID,
}: MediaRowProps) {
  const onPress = available ? onPressProp : undefined;
  const feedback = pressFeedback(press === "content" ? { soft: true } : { android: "fade" });
  const marked = available && nowPlaying !== undefined;
  const large = size === "large";
  const medium = size === "medium";
  const roomy = large || size === "menu";
  const coverSize = large
    ? layout.rowCoverLarge
    : medium
      ? layout.rowCoverMedium
      : size === "menu"
        ? layout.rowCoverMenu
        : layout.rowCover;
  const content = (
    <>
      <View style={styles.cover}>
        <Cover
          images={images}
          shape={shape}
          size={coverSize}
          icon={icon}
          aiCover={aiCover === undefined ? undefined : { ...aiCover, animate: false }}
        />
        {marked ? (
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.scrim,
              shape === "round" ? styles.scrimRound : styles.scrimSquare,
            ]}
          >
            <NowPlayingBars
              state={nowPlaying}
              reduceMotion={reduceMotion}
              testID="now-playing-bars"
            />
          </View>
        ) : null}
      </View>
      <View style={styles.text}>
        <Text
          variant={large ? "subtitle" : "rowTitle"}
          tone={available ? "primary" : "disabled"}
          numberOfLines={1}
        >
          {title}
        </Text>
        {subtitle !== undefined ? (
          <Text variant="meta" tone={available ? "secondary" : "disabled"} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </>
  );

  const still = available
    ? marked
      ? { accessibilityState: { selected: true } }
      : {}
    : {
        accessible: true,
        accessibilityLabel: unavailableLabel ?? title,
        accessibilityState: { disabled: true },
      };

  if (trailing !== undefined) {
    const body =
      onPress === undefined ? (
        <View style={styles.body} {...still}>
          {content}
        </View>
      ) : (
        <Pressable
          android_ripple={feedback.android_ripple}
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={marked ? { selected: true } : undefined}
          onPress={onPress}
          style={({ pressed }) => [styles.body, feedback.style(pressed)]}
        >
          {content}
        </Pressable>
      );
    return (
      <View style={[styles.split, roomy ? styles.rowRoomy : undefined]} testID={testID}>
        {body}
        {trailing}
      </View>
    );
  }

  if (onPress === undefined) {
    return (
      <View style={[styles.row, roomy ? styles.rowRoomy : undefined]} {...still} testID={testID}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      android_ripple={feedback.android_ripple}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={marked ? { selected: true } : undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        roomy ? styles.rowRoomy : undefined,
        feedback.style(pressed),
      ]}
      testID={testID}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: layout.gutter,
    paddingVertical: spacing.xs,
    gap: layout.gap,
  },
  // The menu header and the large row keep their own room: only the song and medium rows tighten to spacing.xs.
  rowRoomy: { paddingVertical: spacing.sm },
  split: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.xs,
    paddingRight: layout.gutter,
  },
  body: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: layout.gutter,
    gap: layout.gap,
  },
  cover: { position: "relative" },
  scrim: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.overlay.onImage,
  },
  scrimRound: { borderRadius: radius.full },
  scrimSquare: { borderRadius: radius.sm },
  text: { flex: 1, gap: spacing.xxs },
});
