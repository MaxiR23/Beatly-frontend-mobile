// INFO: a full-width pill (layout.controlHeight tall, radius.full, color.accent.primary fill) with three states. Idle: its label, pressable. Saving: after motion.aiHistory.spinnerDelay ms the label gives way to the tick spinner in the inverse tone (a save shorter than that never draws it). Done: a color.ai.accent layer fades in over motion.duration.fast and a check (StrokePath, color.text.inverse) is drawn by a progress over motion.aiHistory.check.duration on motion.aiHistory.check.easing; onDone is called once when the draw ends. Under reduce motion the check's container fades in over the same time instead. One accessible button named by the label (the done label once done), busy while saving, disabled and pressable only while idle.
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, View } from "react-native";

import { color } from "../tokens/color.ts";
import { icon } from "../tokens/icon.ts";
import { motion } from "../tokens/motion.ts";
import { radius } from "../tokens/radius.ts";
import { layout } from "../tokens/spacing.ts";
import { StrokePath } from "./GradientFill.tsx";
import { Text } from "./Text.tsx";
import { TickSpinner } from "./TickSpinner.tsx";
import { pressFeedback } from "./pressFeedback.ts";

interface SaveButtonProps {
  label: string;
  doneLabel: string;
  state: "idle" | "saving" | "done";
  onPress: () => void;
  onDone: () => void;
  reduceMotion: boolean;
  testID?: string;
}

// The design's check, M20 6 9 17l-5-5 in a 24 box, scaled to the 100 box of StrokePath.
const CHECK = "M83 25 37.5 70.8 16.7 50";
const CHECK_LENGTH = 100;

export function SaveButton({
  label,
  doneLabel,
  state,
  onPress,
  onDone,
  reduceMotion,
  testID = "save-button",
}: SaveButtonProps) {
  const press = pressFeedback({ on: "accent", shape: "round" });
  const [spinning, setSpinning] = useState(false);
  const [fill] = useState(() => new Animated.Value(0));
  const [draw] = useState(() => new Animated.Value(0));
  const [checkFade] = useState(() => new Animated.Value(0));
  const latest = useRef(onDone);
  useEffect(() => {
    latest.current = onDone;
  });

  useEffect(() => {
    if (state !== "saving") {
      setSpinning(false);
      return;
    }
    const timer = setTimeout(() => {
      setSpinning(true);
    }, motion.aiHistory.spinnerDelay);
    return () => {
      clearTimeout(timer);
    };
  }, [state]);

  useEffect(() => {
    if (state !== "done") {
      fill.setValue(0);
      draw.setValue(0);
      checkFade.setValue(0);
      return;
    }
    // A stopped run never reports its end, whatever the driver says.
    let live = true;
    const fillRun = Animated.timing(fill, {
      toValue: 1,
      duration: motion.duration.fast,
      useNativeDriver: true,
    });
    const check = reduceMotion
      ? Animated.timing(checkFade, {
          toValue: 1,
          duration: motion.aiHistory.check.duration,
          useNativeDriver: true,
        })
      : Animated.timing(draw, {
          toValue: 1,
          duration: motion.aiHistory.check.duration,
          easing: Easing.bezier(...motion.aiHistory.check.easing),
          useNativeDriver: false,
        });
    if (reduceMotion) draw.setValue(1);
    else checkFade.setValue(1);
    fillRun.start();
    check.start(({ finished }) => {
      if (finished && live) latest.current();
    });
    return () => {
      live = false;
      fillRun.stop();
      check.stop();
    };
  }, [state, reduceMotion, fill, draw, checkFade]);

  const idle = state === "idle";
  return (
    <Pressable
      testID={testID}
      android_ripple={press.android_ripple}
      accessibilityRole="button"
      accessibilityLabel={state === "done" ? doneLabel : label}
      accessibilityState={{ busy: state === "saving", disabled: !idle }}
      disabled={!idle}
      onPress={onPress}
      style={({ pressed }) => [styles.button, press.style(pressed)]}
    >
      {spinning && state === "saving" ? (
        <TickSpinner tone="inverse" size="md" reduceMotion={reduceMotion} />
      ) : state === "done" ? null : (
        <Text variant="button" tone="inverse">
          {label}
        </Text>
      )}
      {state === "done" ? (
        <>
          <Animated.View
            testID="save-button-done"
            pointerEvents="none"
            style={[styles.done, { opacity: fill }]}
          />
          <Animated.View
            testID="save-button-check"
            pointerEvents="none"
            style={[styles.check, { opacity: checkFade }]}
          >
            <View style={styles.checkBox}>
              <StrokePath
                d={CHECK}
                strokeWidth={icon.checkStroke}
                color={color.text.inverse}
                pathLength={CHECK_LENGTH}
                progress={draw}
              />
            </View>
          </Animated.View>
        </>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flex: 1,
    height: layout.controlHeight,
    borderRadius: radius.full,
    backgroundColor: color.accent.primary,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  done: { ...StyleSheet.absoluteFill, backgroundColor: color.ai.accent },
  check: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  checkBox: { width: icon.size.lg, height: icon.size.lg },
});
