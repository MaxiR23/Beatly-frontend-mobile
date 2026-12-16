// INFO: a brief message with one action and a timer line that empties over duration: it enters rising motion.aiHistory.snackbar.offset and fading in over motion.aiHistory.snackbar.duration on motion.easing.enter, and the line (border.widthFocused tall, color.text.tertiary) shrinks from full width to 0 over duration, linear, on the native driver. The line only draws: the caller owns the time. On iOS a GlassSurface barRect (message in typography.body, the action in typography.button); on Android the Material 3 snackbar look of Notice (color.surface.inverse, radius.xs, shadow.floating, inverse text). The message is announced (useAnnounce on iOS, a polite live region on Android), and when a screen reader is on the focus goes to the action, so it is one double tap away inside the window. Under reduce motion it only fades in and the line fades out instead of shrinking.
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";
import { radius } from "../tokens/radius.ts";
import { shadow } from "../tokens/shadow.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { GlassSurface } from "./GlassSurface.tsx";
import { Text } from "./Text.tsx";
import { isAndroidVariant } from "./platform.ts";
import { pressFeedback } from "./pressFeedback.ts";
import { useAnnounce } from "./useAnnounce.ts";

interface SnackbarProps {
  message: string;
  action: { label: string; onPress: () => void };
  // Milliseconds the timer line takes to empty.
  duration: number;
  reduceMotion: boolean;
  testID?: string;
}

export function Snackbar({
  message,
  action,
  duration,
  reduceMotion,
  testID = "snackbar",
}: SnackbarProps) {
  useAnnounce(message);
  const android = isAndroidVariant();
  const [entered] = useState(() => new Animated.Value(0));
  const [line] = useState(() => new Animated.Value(1));
  const actionRef = useRef<ComponentRef<typeof View>>(null);
  const press = pressFeedback({ on: android ? "accent" : "surface", shape: "round" });

  useEffect(() => {
    const enter = Animated.timing(entered, {
      toValue: 1,
      duration: motion.aiHistory.snackbar.duration,
      easing: Easing.bezier(...motion.easing.enter),
      useNativeDriver: true,
    });
    const empty = Animated.timing(line, {
      toValue: 0,
      duration,
      easing: (t) => Easing.linear(t),
      useNativeDriver: true,
    });
    enter.start();
    empty.start();
    return () => {
      enter.stop();
      empty.stop();
    };
  }, [entered, line, duration]);

  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (!on || !live) return;
      const node = actionRef.current;
      if (node !== null) AccessibilityInfo.sendAccessibilityEvent(node, "focus");
    });
    return () => {
      live = false;
    };
  }, []);

  const content = (
    <View style={styles.column}>
      <View style={styles.row}>
        <View style={styles.message}>
          <Text variant="body" tone={android ? "inverse" : "primary"}>
            {message}
          </Text>
        </View>
        <Pressable
          ref={actionRef}
          android_ripple={press.android_ripple}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          style={({ pressed }) => [styles.action, press.style(pressed)]}
        >
          <Text variant="button" tone={android ? "inverse" : "primary"}>
            {action.label}
          </Text>
        </Pressable>
      </View>
      <Animated.View
        testID="snackbar-line"
        style={[
          styles.line,
          reduceMotion
            ? { opacity: line }
            : {
                transform: [{ scaleX: line }],
                transformOrigin: "left center",
              },
        ]}
      />
    </View>
  );

  return (
    <Animated.View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        opacity: entered,
        transform: reduceMotion
          ? []
          : [
              {
                translateY: entered.interpolate({
                  inputRange: [0, 1],
                  outputRange: [motion.aiHistory.snackbar.offset, 0],
                }),
              },
            ],
      }}
    >
      {android ? (
        <View style={styles.androidSurface}>{content}</View>
      ) : (
        <GlassSurface variant="barRect">{content}</GlassSurface>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  column: { alignSelf: "stretch" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: layout.controlHeight,
    paddingStart: spacing.lg,
    paddingEnd: spacing.sm,
    gap: spacing.sm,
  },
  message: { flex: 1, paddingVertical: spacing.md },
  action: {
    minHeight: layout.controlHeight,
    paddingHorizontal: spacing.md,
    justifyContent: "center",
  },
  line: { height: border.widthFocused, backgroundColor: color.text.tertiary },
  androidSurface: {
    backgroundColor: color.surface.inverse,
    borderRadius: radius.xs,
    overflow: "hidden",
    ...shadow.floating,
  },
});
