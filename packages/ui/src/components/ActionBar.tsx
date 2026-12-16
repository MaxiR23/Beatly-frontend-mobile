// INFO: a bottom bar on color.surface.raised with a border.width color.surface.border line on top, holding the caller's buttons in a row (spacing.sm apart); the caller passes the window's bottom inset. At mount it rises from below, its own height, to rest over motion.aiHistory.bar on motion.easing.enter, on the native driver; under reduce motion it only fades in. It leaves at once when unmounted (the design draws no exit).
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";
import { spacing } from "../tokens/spacing.ts";

interface ActionBarProps {
  reduceMotion: boolean;
  bottomInset: number;
  children: ReactNode;
  testID?: string;
}

export function ActionBar({
  reduceMotion,
  bottomInset,
  children,
  testID = "action-bar",
}: ActionBarProps) {
  const [rise] = useState(() => new Animated.Value(0));
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const run = Animated.timing(rise, {
      toValue: 1,
      duration: motion.aiHistory.bar,
      easing: Easing.bezier(...motion.easing.enter),
      useNativeDriver: true,
    });
    run.start();
    return () => {
      run.stop();
    };
  }, [rise]);

  return (
    <Animated.View
      testID={testID}
      onLayout={(event) => {
        setHeight(event.nativeEvent.layout.height);
      }}
      style={[
        styles.bar,
        { paddingBottom: bottomInset + spacing.md },
        {
          opacity: rise,
          transform: reduceMotion
            ? []
            : [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
    backgroundColor: color.surface.raised,
    borderTopWidth: border.width,
    borderTopColor: color.surface.border,
  },
});
