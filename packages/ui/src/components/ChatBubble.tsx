// INFO: the user's chat bubble: color.surface.bubble, radius.bubble on every corner, aligned to the end and at most layout.bubbleShare.user of the list's width; the caller passes the text as a Text. With enter it grows from its bottom right corner (Crece: opacity 0 and motion.aiChat.grow.from scale to rest over motion.aiChat.grow.duration on motion.aiChat.grow.easing, native driver) once at mount: the prop is read at mount, and any re-run after the start (a reduce motion flip either way, fast refresh or an effect remount such as StrictMode's, which the app does not use) draws it at rest. Under reduce motion it only fades in over motion.duration.base. Without enter it is at rest from the first frame.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet } from "react-native";

import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";

interface ChatBubbleProps {
  children: ReactNode;
  // Plays Crece when the bubble mounts; read once.
  enter: boolean;
  reduceMotion: boolean;
  testID?: string;
}

export function ChatBubble({ children, enter, reduceMotion, testID }: ChatBubbleProps) {
  const [play] = useState(() => enter);
  const [progress] = useState(() => new Animated.Value(play ? 0 : 1));
  // Set when a run reached its end, so a later reduce motion flip never replays it.
  const done = useRef(!play);
  const started = useRef(false);

  useEffect(() => {
    if (done.current) return;
    if (started.current) {
      // Any re-run after the start (a reduce motion flip, fast refresh, an effect remount): the bubble is drawn at rest.
      progress.setValue(1);
      done.current = true;
      return;
    }
    started.current = true;
    const run = Animated.timing(progress, {
      toValue: 1,
      duration: reduceMotion ? motion.duration.base : motion.aiChat.grow.duration,
      easing: reduceMotion
        ? (t: number) => Easing.linear(t)
        : Easing.bezier(...motion.aiChat.grow.easing),
      useNativeDriver: true,
    });
    run.start(({ finished }) => {
      if (finished) done.current = true;
    });
    return () => {
      run.stop();
    };
  }, [reduceMotion, progress]);

  const opacity = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  return (
    <Animated.View
      style={[
        styles.bubble,
        play && !reduceMotion
          ? {
              transformOrigin: "bottom right",
              opacity,
              transform: [
                {
                  scale: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [motion.aiChat.grow.from, 1],
                  }),
                },
              ],
            }
          : play
            ? { opacity }
            : null,
      ]}
      testID={testID}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    alignSelf: "flex-end",
    maxWidth: `${String(layout.bubbleShare.user * 100)}%`,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.bubble,
    backgroundColor: color.surface.bubble,
  },
});
