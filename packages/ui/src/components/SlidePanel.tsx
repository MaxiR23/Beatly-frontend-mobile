// INFO: a full-size layer on color.surface.base that enters from the right (translateX from the window width to 0 over motion.duration.slow on motion.easing.enter) and leaves to the right (over motion.duration.base on motion.easing.exit), on the native driver; onClosed is called once when the leaving run finishes (never when it was stopped or the component unmounted). The caller mounts it with open true and unmounts it in onClosed, as Sheet. Under reduce motion only its opacity runs, over the same durations. While closing it takes no touches.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, useWindowDimensions } from "react-native";

import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";

interface SlidePanelProps {
  open: boolean;
  reduceMotion: boolean;
  onClosed: () => void;
  children: ReactNode;
  testID?: string;
}

export function SlidePanel({
  open,
  reduceMotion,
  onClosed,
  children,
  testID = "slide-panel",
}: SlidePanelProps) {
  const { width } = useWindowDimensions();
  // 0 is out (to the right, or transparent), 1 is at rest.
  const [shown] = useState(() => new Animated.Value(0));
  const latest = useRef(onClosed);
  useEffect(() => {
    latest.current = onClosed;
  });

  useEffect(() => {
    // A stopped run never reports its end, whatever the driver says.
    let live = true;
    const [x1, y1, x2, y2] = open ? motion.easing.enter : motion.easing.exit;
    const run = Animated.timing(shown, {
      toValue: open ? 1 : 0,
      duration: open ? motion.duration.slow : motion.duration.base,
      easing: Easing.bezier(x1, y1, x2, y2),
      useNativeDriver: true,
    });
    run.start(({ finished }) => {
      if (finished && live && !open) latest.current();
    });
    return () => {
      live = false;
      run.stop();
    };
  }, [open, shown]);

  return (
    <Animated.View
      testID={testID}
      pointerEvents={open ? "auto" : "none"}
      style={[
        styles.panel,
        reduceMotion
          ? { opacity: shown }
          : {
              transform: [
                {
                  translateX: shown.interpolate({ inputRange: [0, 1], outputRange: [width, 0] }),
                },
              ],
            },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: { ...StyleSheet.absoluteFill, backgroundColor: color.surface.base },
});
