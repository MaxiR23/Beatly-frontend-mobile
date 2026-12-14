// INFO: the AI's typing indicator: three dots in an AI bubble, each rising and brightening in a loop, motion.typing.stagger after the one before, on the native driver; static at full brightness under reduce motion; one accessible element with the label the caller passes.
import { useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { ChatBubble } from "./ChatBubble.tsx";

const DOTS = [0, 1, 2] as const;
// The loop rests for the last fifth of its period, the rise and the fall take two fifths each.
const RISE_SHARE = 0.4;

interface TypingDotsProps {
  label: string;
  reduceMotion: boolean;
}

export function TypingDots({ label, reduceMotion }: TypingDotsProps) {
  const [values] = useState(() => DOTS.map(() => new Animated.Value(reduceMotion ? 1 : 0)));

  useEffect(() => {
    if (reduceMotion) {
      values.forEach((value) => {
        value.setValue(1);
      });
      return;
    }
    const runs = values.map((value, index) => {
      value.setValue(0);
      const leg = (toValue: number) =>
        Animated.timing(value, {
          toValue,
          duration: motion.typing.period * RISE_SHARE,
          useNativeDriver: true,
        });
      return Animated.sequence([
        Animated.delay(index * motion.typing.stagger),
        Animated.loop(
          Animated.sequence([
            leg(1),
            leg(0),
            Animated.delay(motion.typing.period * (1 - 2 * RISE_SHARE)),
          ]),
        ),
      ]);
    });
    runs.forEach((run) => {
      run.start();
    });
    return () => {
      runs.forEach((run) => {
        run.stop();
      });
    };
  }, [values, reduceMotion]);

  return (
    <ChatBubble role="ai">
      <View accessible accessibilityLabel={label} style={styles.row} testID="typing-dots">
        {values.map((value, index) => (
          <Animated.View
            key={`dot-${String(index)}`}
            testID="typing-dot"
            style={[
              styles.dot,
              reduceMotion
                ? null
                : {
                    opacity: value.interpolate({
                      inputRange: [0, 1],
                      outputRange: [motion.typing.restOpacity, 1],
                    }),
                    transform: [
                      {
                        translateY: value.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, -motion.typing.rise],
                        }),
                      },
                    ],
                  },
            ]}
          />
        ))}
      </View>
    </ChatBubble>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: spacing.xs },
  dot: {
    width: layout.typingDot,
    height: layout.typingDot,
    borderRadius: radius.full,
    backgroundColor: color.text.secondary,
  },
});
