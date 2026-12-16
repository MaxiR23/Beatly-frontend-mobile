// INFO: the AI's working indicator: an eight-tick spinner (TickSpinner: icon.size.sm, color.ai.accent, opacities motion.aiWorking.tickOpacity around the circle, turning one tick every motion.aiWorking.period / ticks ms), then one line (typography.button, numberOfLines 1, ellipsis) with a shine: color.ai.workingText with a color.ai.workingTextPeak band crossing it over motion.aiWorking.shine.duration, linear, looping, on the native driver. The phrases (strings, already translated by the caller) advance every motion.aiWorking.phrase ms and stay on the last, never looping; a new task is a new mount, the caller keys it. Under reduce motion: no rotation, no shine, the line in color.text.secondary, the phrases still advance. One accessible progressbar labelled with the current phrase, announced as it changes (useAnnounce on iOS, a polite live region on Android). See docs/design/ai/README.md.
import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";
import { spacing } from "../tokens/spacing.ts";
import { AlphaMask } from "./AlphaMask.tsx";
import { GradientFill } from "./GradientFill.tsx";
import { Text } from "./Text.tsx";
import { TickSpinner } from "./TickSpinner.tsx";
import { useAnnounce } from "./useAnnounce.ts";

interface AiWorkingProps {
  phrases: readonly string[];
  reduceMotion: boolean;
  testID?: string;
}

const working = motion.aiWorking;
export function AiWorking({ phrases, reduceMotion, testID = "ai-working" }: AiWorkingProps) {
  const [index, setIndex] = useState(0);
  const [shine] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);
  const last = phrases.length - 1;
  const phrase = phrases[index] ?? "";
  useAnnounce(phrase);

  // The phrases advance under reduce motion too.
  useEffect(() => {
    if (index >= last) return;
    const timer = setTimeout(() => {
      setIndex(index + 1);
    }, working.phrase);
    return () => {
      clearTimeout(timer);
    };
  }, [index, last]);

  useEffect(() => {
    if (reduceMotion) return;
    shine.setValue(0);
    const cross = Animated.loop(
      Animated.timing(shine, {
        toValue: 1,
        duration: working.shine.duration,
        easing: (t) => Easing.linear(t),
        useNativeDriver: true,
      }),
    );
    cross.start();
    return () => {
      cross.stop();
    };
  }, [reduceMotion, shine]);

  const bandWidth = working.shine.bandShare * width;

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={phrase}
      accessibilityLiveRegion="polite"
      style={styles.row}
    >
      <TickSpinner
        tone="aiAccent"
        size="sm"
        reduceMotion={reduceMotion}
        testID="ai-working-spinner"
        tickTestID="ai-working-tick"
      />
      {reduceMotion ? (
        <View style={styles.line}>
          <Text variant="button" tone="secondary" numberOfLines={1}>
            {phrase}
          </Text>
        </View>
      ) : (
        <View
          style={styles.line}
          onLayout={(event) => {
            setWidth(event.nativeEvent.layout.width);
          }}
        >
          <View style={styles.sizing}>
            <Text variant="button" numberOfLines={1}>
              {phrase}
            </Text>
          </View>
          <AlphaMask
            testID="ai-working-shine"
            mask={
              <Text variant="button" numberOfLines={1}>
                {phrase}
              </Text>
            }
          >
            <View style={styles.base} />
            {width > 0 ? (
              <Animated.View
                style={[
                  styles.band,
                  {
                    width: bandWidth,
                    transform: [
                      {
                        translateX: shine.interpolate({
                          inputRange: [0, 1],
                          outputRange: [working.shine.from * width, working.shine.to * width],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <GradientFill
                  angle={90}
                  colorStops={[
                    { color: color.ai.workingText, offset: 0 },
                    { color: color.ai.workingTextPeak, offset: 0.5 },
                    { color: color.ai.workingText, offset: 1 },
                  ]}
                />
              </Animated.View>
            ) : null}
          </AlphaMask>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minWidth: 0 },
  line: { flex: 1, minWidth: 0 },
  sizing: { opacity: 0 },
  base: { ...StyleSheet.absoluteFill, backgroundColor: color.ai.workingText },
  band: { position: "absolute", top: 0, bottom: 0, left: 0 },
});
