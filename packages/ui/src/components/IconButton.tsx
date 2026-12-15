// INFO: an icon-only square pressable with a control-height touch target; primary is the large accent play button, primaryCompact is the control-height accent circle, disabled greys it out and ignores presses, selected is a toggle's on and off tone, busy swaps the glyph for a spinner; an optional icon size and a filled glyph; narrow keeps the control height on a narrower width; field squares it to the text field's height (the send button beside a MessageField, the SearchBar's clear); androidPress fade drops the Android ripple for the fade; launch, a number that changes, plays Despega once on each new value after mount (the button presses to motion.aiChat.launch.scale and back, its arrow leaves upward fading out and returns from below, on the native driver; nothing under reduce motion), and without it the button is drawn with no wrapper at all.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet } from "react-native";

import { color } from "../tokens/color.ts";
import type { icon as iconTokens } from "../tokens/icon.ts";
import { motion } from "../tokens/motion.ts";
import { radius } from "../tokens/radius.ts";
import { layout } from "../tokens/spacing.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { isAndroidVariant } from "./platform.ts";
import { toneColor, type Tone } from "./tone.ts";
import { pressFeedback } from "./pressFeedback.ts";

interface IconButtonProps {
  icon: IconName;
  accessibilityLabel: string;
  onPress: () => void;
  variant?: "plain" | "primary" | "primaryCompact";
  // When defined the button is a toggle: primary tone when true, secondary when false.
  selected?: boolean;
  busy?: boolean;
  disabled?: boolean;
  iconSize?: keyof typeof iconTokens.size;
  filled?: boolean;
  narrow?: boolean;
  // Squares the box to the height of a text field of the platform.
  field?: boolean;
  androidPress?: "ripple" | "fade";
  // Each new value after mount plays Despega once; the first render plays nothing.
  launch?: number;
  reduceMotion?: boolean;
}

export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  variant = "plain",
  selected,
  busy,
  disabled,
  iconSize,
  filled,
  narrow,
  field,
  androidPress,
  launch,
  reduceMotion = false,
}: IconButtonProps) {
  const primary = variant === "primary";
  const compact = variant === "primaryCompact";
  const accent = primary || compact;
  const tone: Tone =
    disabled === true
      ? "disabled"
      : accent
        ? "inverse"
        : selected === undefined
          ? "primary"
          : selected
            ? "primary"
            : "secondary";
  const state: { selected?: boolean; busy?: boolean; disabled?: boolean } = {};
  if (selected !== undefined) state.selected = selected;
  if (busy !== undefined) state.busy = busy;
  if (disabled !== undefined) state.disabled = disabled;
  const press = pressFeedback({
    on: accent ? "accent" : "surface",
    shape: "round",
    ...(androidPress !== undefined ? { android: androidPress } : {}),
  });
  const fieldSide = isAndroidVariant() ? layout.fieldHeightAndroid : layout.fieldHeight;
  const draw = (wrap: (glyph: ReactNode) => ReactNode) => (
    <Pressable
      android_ripple={press.android_ripple}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={
        selected === undefined && busy === undefined && disabled === undefined ? undefined : state
      }
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.box,
        narrow === true && styles.narrow,
        primary && styles.primary,
        compact && styles.compact,
        accent && disabled === true && styles.inactive,
        field === true && { width: fieldSide, height: fieldSide },
        press.style(pressed),
      ]}
    >
      {busy === true ? (
        <ActivityIndicator color={toneColor[tone]} testID="icon-button-busy" />
      ) : (
        wrap(
          <Icon
            name={icon}
            size={iconSize ?? (primary ? "xl" : "lg")}
            tone={tone}
            filled={filled}
          />,
        )
      )}
    </Pressable>
  );
  if (launch === undefined) return draw((glyph) => glyph);
  return (
    <Despega launch={launch} reduceMotion={reduceMotion}>
      {(arrow) => draw(arrow)}
    </Despega>
  );
}

interface DespegaProps {
  launch: number;
  reduceMotion: boolean;
  children: (arrow: (glyph: ReactNode) => ReactNode) => ReactNode;
}

// Despega: the button presses and its arrow leaves upward and comes back from below.
function Despega({ launch, reduceMotion, children }: DespegaProps) {
  const [scale] = useState(() => new Animated.Value(1));
  const [lift] = useState(() => new Animated.Value(0));
  const last = useRef(launch);
  const { travel } = motion.aiChat.launch;

  useEffect(() => {
    if (last.current === launch) return;
    last.current = launch;
    if (reduceMotion) return;
    const { press, peakAt, turnAt, easing } = motion.aiChat.launch;
    const bezier = Easing.bezier(...easing);
    const enter = Easing.bezier(...motion.easing.enter);
    scale.setValue(1);
    lift.setValue(0);
    const run = Animated.parallel([
      Animated.sequence([
        Animated.timing(scale, {
          toValue: motion.aiChat.launch.scale,
          duration: press * peakAt,
          easing: enter,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: press * (1 - peakAt),
          easing: enter,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(lift, {
          toValue: -travel,
          duration: motion.duration.slow * turnAt,
          easing: bezier,
          useNativeDriver: true,
        }),
        Animated.timing(lift, { toValue: travel, duration: 0, useNativeDriver: true }),
        Animated.timing(lift, {
          toValue: 0,
          duration: motion.duration.slow * (1 - turnAt),
          easing: bezier,
          useNativeDriver: true,
        }),
      ]),
    ]);
    run.start();
    return () => {
      run.stop();
      scale.setValue(1);
      lift.setValue(0);
    };
  }, [launch, reduceMotion, scale, lift, travel]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      {children((glyph) => (
        <Animated.View
          style={{
            opacity: lift.interpolate({
              inputRange: [-travel, 0, travel],
              outputRange: [0, 1, 0],
            }),
            transform: [{ translateY: lift }],
          }}
        >
          {glyph}
        </Animated.View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: layout.controlHeight,
    height: layout.controlHeight,
    alignItems: "center",
    justifyContent: "center",
  },
  narrow: { width: layout.iconButtonNarrow },
  primary: {
    width: layout.playButton,
    height: layout.playButton,
    borderRadius: radius.full,
    backgroundColor: color.accent.primary,
  },
  compact: { borderRadius: radius.full, backgroundColor: color.accent.primary },
  inactive: { backgroundColor: color.surface.control },
});
