// INFO: the eight-tick spinner: ticks (layout.aiTicks, opacities motion.aiWorking.tickOpacity around the circle) in the color of its tone (aiAccent on the background, inverse on a white button), at icon.size.sm or icon.size.md, turning one tick every motion.aiWorking.period / ticks ms on the native driver. Under reduce motion it does not turn. It is decorative (hidden from assistive technology): the caller owns the accessible name. Drawn by AiWorking and by the rename sheet's save button.
import { useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { icon } from "../tokens/icon.ts";
import { motion } from "../tokens/motion.ts";
import { radius } from "../tokens/radius.ts";
import { layout } from "../tokens/spacing.ts";
import { toneColor } from "./tone.ts";

interface TickSpinnerProps {
  tone: "aiAccent" | "inverse";
  size?: "sm" | "md";
  reduceMotion: boolean;
  testID?: string;
  tickTestID?: string;
}

const working = motion.aiWorking;
const ticks = Array.from({ length: working.ticks }, (_, k) => ({
  rotation: (k * 360) / working.ticks,
  opacity:
    working.tickOpacity.from +
    ((working.tickOpacity.to - working.tickOpacity.from) * k) / (working.ticks - 1),
}));

export function TickSpinner({
  tone,
  size = "sm",
  reduceMotion,
  testID = "tick-spinner",
  tickTestID = "tick-spinner-tick",
}: TickSpinnerProps) {
  const [spin] = useState(() => new Animated.Value(0));
  const side = icon.size[size];
  const unit = side / layout.aiTicks.units;
  const tickWidth = layout.aiTicks.width * unit;
  const tickHeight = (layout.aiTicks.to - layout.aiTicks.from + layout.aiTicks.width) * unit;
  const tickTop = (layout.aiTicks.from - layout.aiTicks.width / 2) * unit;

  useEffect(() => {
    if (reduceMotion) return;
    spin.setValue(0);
    const turn = Animated.loop(
      Animated.sequence(
        ticks.map((_, k) =>
          Animated.sequence([
            Animated.delay(working.period / working.ticks),
            Animated.timing(spin, { toValue: k + 1, duration: 0, useNativeDriver: true }),
          ]),
        ),
      ),
    );
    turn.start();
    return () => {
      turn.stop();
    };
  }, [reduceMotion, spin]);

  return (
    <Animated.View
      testID={testID}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        { width: side, height: side },
        reduceMotion
          ? null
          : {
              transform: [
                {
                  rotate: spin.interpolate({
                    inputRange: [0, working.ticks],
                    outputRange: ["0deg", "360deg"],
                  }),
                },
              ],
            },
      ]}
    >
      {ticks.map(({ rotation, opacity }) => (
        <View
          key={rotation}
          style={[styles.tickSlot, { transform: [{ rotate: `${String(rotation)}deg` }] }]}
        >
          <View
            testID={tickTestID}
            style={[
              styles.tick,
              {
                top: tickTop,
                width: tickWidth,
                height: tickHeight,
                backgroundColor: toneColor[tone],
                opacity,
              },
            ]}
          />
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tickSlot: { ...StyleSheet.absoluteFill, alignItems: "center" },
  tick: { position: "absolute", borderRadius: radius.full },
});
