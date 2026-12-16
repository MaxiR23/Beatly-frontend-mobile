// INFO: a row of the AI conversation history: an icon box (layout.rowIconBox, color.surface.control, radius.sm) with the kind's glyph, the title in one line (typography.rowTitle), the meta (typography.meta, secondary) with a pin before it when pinned, and a trailing slot (the options button) drawn only outside selection mode, as a sibling of the pressable part so both are reachable by screen readers. The open conversation (current) has the color.surface.control fill and a border.width color.ai.focus border; a color.overlay.clear border keeps the rest from shifting. In selection mode a check circle leads the row (a color.text.disabled ring, filled with color.accent.primary and an inverse check when selected, popping in from motion.enterScale over motion.duration.base) and the row is a checkbox. Long press, and the longpress accessibility action, call onLongPress. When pinned goes from false to true on the mounted row, in the commit that moves it, the pin pops through motion.aiHistory.pinPop (aiAccent fading to secondary) and the row arrives (from opacity 0 and motion.aiHistory.arrive.offset above): started from a layout effect so no frame is drawn at rest first; a row mounted pinned, or unpinned, plays nothing. A flash that changes plays one aiAccent copy of the title fading out over motion.aiHistory.flash, also from a layout effect. Under reduce motion nothing scales or moves: the pin's accent fades out, the row fades in and the check circle fades in.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text as NativeText, View } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { icon } from "../tokens/icon.ts";
import { motion } from "../tokens/motion.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { maxFontScale, typography } from "../tokens/typography.ts";
import { Icon } from "./Icon.tsx";
import { Text } from "./Text.tsx";
import { toneColor } from "./tone.ts";
import { pressFeedback } from "./pressFeedback.ts";

interface ConversationRowProps {
  title: string;
  meta: string;
  icon: "listMusic" | "circleHelp";
  pinned: boolean;
  current: boolean;
  selecting: boolean;
  selected: boolean;
  // Translated by the caller.
  accessibilityLabel: string;
  // The label of the long press for screen readers, translated by the caller.
  selectLabel: string;
  onPress: () => void;
  onLongPress?: () => void;
  // The options button: drawn only while not selecting.
  trailing?: ReactNode;
  // A number that changes plays the title's flash once (the IconButton launch pattern).
  flash?: number | undefined;
  reduceMotion: boolean;
  testID?: string;
}

export function ConversationRow({
  title,
  meta,
  icon: glyph,
  pinned,
  current,
  selecting,
  selected,
  accessibilityLabel,
  selectLabel,
  onPress,
  onLongPress,
  trailing,
  flash,
  reduceMotion,
  testID = "conversation-row",
}: ConversationRowProps) {
  const press = pressFeedback({ android: "fade" });
  // 1 is at rest. A pin pop and an arrival start from 0.
  const [pop] = useState(() => new Animated.Value(1));
  const [arrive] = useState(() => new Animated.Value(1));
  const [flashing] = useState(() => new Animated.Value(0));
  const wasPinned = useRef(pinned);
  const lastFlash = useRef(flash);

  useLayoutEffect(() => {
    const was = wasPinned.current;
    wasPinned.current = pinned;
    if (was || !pinned) return;
    const enter = Easing.bezier(...motion.easing.enter);
    pop.setValue(0);
    arrive.setValue(0);
    const run = Animated.parallel([
      Animated.timing(pop, {
        toValue: 1,
        duration: motion.aiHistory.pinPop.duration,
        easing: enter,
        useNativeDriver: true,
      }),
      Animated.timing(arrive, {
        toValue: 1,
        duration: motion.aiHistory.arrive.duration,
        easing: enter,
        useNativeDriver: true,
      }),
    ]);
    run.start();
    return () => {
      run.stop();
      pop.setValue(1);
      arrive.setValue(1);
    };
  }, [pinned, pop, arrive]);

  useLayoutEffect(() => {
    if (lastFlash.current === flash) return;
    lastFlash.current = flash;
    flashing.setValue(1);
    const run = Animated.timing(flashing, {
      toValue: 0,
      duration: motion.aiHistory.flash,
      easing: Easing.bezier(...motion.easing.enter),
      useNativeDriver: true,
    });
    run.start();
    return () => {
      run.stop();
      flashing.setValue(0);
    };
  }, [flash, flashing]);

  const { at, scales } = motion.aiHistory.pinPop;
  return (
    <Animated.View
      testID={testID}
      style={[
        styles.row,
        current && !selecting ? styles.current : null,
        selecting && selected ? styles.selected : null,
        {
          opacity: arrive,
          transform: reduceMotion
            ? []
            : [
                {
                  translateY: arrive.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-motion.aiHistory.arrive.offset, 0],
                  }),
                },
              ],
        },
      ]}
    >
      <Pressable
        android_ripple={press.android_ripple}
        accessibilityRole={selecting ? "checkbox" : "button"}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={selecting ? { checked: selected } : { selected: current }}
        accessibilityActions={
          selecting || onLongPress === undefined
            ? undefined
            : [{ name: "longpress", label: selectLabel }]
        }
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "longpress") onLongPress?.();
        }}
        onPress={onPress}
        onLongPress={onLongPress}
        style={({ pressed }) => [styles.main, press.style(pressed)]}
      >
        {selecting ? <SelectCheck selected={selected} reduceMotion={reduceMotion} /> : null}
        <View style={styles.iconBox}>
          <Icon name={glyph} size="sm" tone="secondary" />
        </View>
        <View style={styles.text}>
          <View>
            <Text variant="rowTitle" numberOfLines={1}>
              {title}
            </Text>
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { opacity: flashing }]}
              testID="conversation-row-flash"
            >
              <NativeText
                style={[typography.rowTitle, { color: toneColor.aiAccent }]}
                maxFontSizeMultiplier={maxFontScale}
                numberOfLines={1}
                importantForAccessibility="no-hide-descendants"
              >
                {title}
              </NativeText>
            </Animated.View>
          </View>
          <View style={styles.metaRow}>
            {pinned ? (
              <Animated.View
                testID="conversation-row-pin"
                style={[
                  styles.pin,
                  reduceMotion
                    ? null
                    : {
                        transform: [
                          {
                            scale: pop.interpolate({
                              inputRange: [...at],
                              outputRange: [...scales],
                            }),
                          },
                        ],
                      },
                ]}
              >
                <Icon name="pin" size="sm" tone="secondary" />
                <Animated.View
                  testID="conversation-row-pin-accent"
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      opacity: pop.interpolate({
                        inputRange: [0, 0.5, 1],
                        outputRange: [1, 1, 0],
                      }),
                    },
                  ]}
                >
                  <Icon name="pin" size="sm" tone="aiAccent" />
                </Animated.View>
              </Animated.View>
            ) : null}
            <Text variant="meta" tone="secondary" numberOfLines={1}>
              {meta}
            </Text>
          </View>
        </View>
      </Pressable>
      {selecting ? null : trailing}
    </Animated.View>
  );
}

interface SelectCheckProps {
  selected: boolean;
  reduceMotion: boolean;
}

function SelectCheck({ selected, reduceMotion }: SelectCheckProps) {
  const [entered] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const run = Animated.timing(entered, {
      toValue: 1,
      duration: motion.duration.base,
      easing: Easing.bezier(...motion.easing.enter),
      useNativeDriver: true,
    });
    run.start();
    return () => {
      run.stop();
    };
  }, [entered]);
  return (
    <Animated.View
      testID="conversation-row-check"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.check,
        selected ? styles.checkOn : styles.checkOff,
        {
          opacity: entered,
          transform: reduceMotion
            ? []
            : [
                {
                  scale: entered.interpolate({
                    inputRange: [0, 1],
                    outputRange: [motion.enterScale, 1],
                  }),
                },
              ],
        },
      ]}
    >
      {selected ? <Icon name="check" size="sm" tone="inverse" /> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingStart: spacing.md,
    paddingEnd: spacing.xs,
    paddingVertical: spacing.md,
    gap: layout.gap,
    borderRadius: radius.md,
    borderWidth: border.width,
    borderColor: color.overlay.clear,
  },
  current: { backgroundColor: color.surface.control, borderColor: color.ai.focus },
  selected: { backgroundColor: color.surface.control },
  main: { flex: 1, flexDirection: "row", alignItems: "center", gap: layout.gap, minWidth: 0 },
  iconBox: {
    width: layout.rowIconBox,
    height: layout.rowIconBox,
    borderRadius: radius.sm,
    backgroundColor: color.surface.control,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, gap: spacing.xxs, minWidth: 0 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  pin: { width: icon.size.sm, height: icon.size.sm },
  check: {
    width: icon.size.lg,
    height: icon.size.lg,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOff: { borderWidth: border.widthFocused, borderColor: color.text.disabled },
  checkOn: { backgroundColor: color.accent.primary },
});
