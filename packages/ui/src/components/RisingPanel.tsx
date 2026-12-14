// INFO: the app behind and a full-screen panel that rises over it: opening (motion.duration.slow, motion.easing.enter) scales what is behind down to motion.behindSheetScale and darkens it toward overlay.backdrop while the panel slides up from the window's bottom; closing (motion.duration.base, motion.easing.exit) reverses it and then calls onClosed, on the native driver; under reduce motion nothing scales or moves, the panel and the dim fade over motion.duration.base. The panel is drawn only from the start of the opening to the end of the closing, so its state is gone when it closes; while closed the content behind has scale 1 and the dim takes no touches. The caller passes the panel's contents.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";

import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";

interface RisingPanelProps {
  open: boolean;
  // The close animation ended and the panel is gone.
  onClosed?: (() => void) | undefined;
  reduceMotion: boolean;
  panel: ReactNode;
  children: ReactNode;
  testID?: string;
}

export function RisingPanel({
  open,
  onClosed,
  reduceMotion,
  panel,
  children,
  testID = "rising-panel",
}: RisingPanelProps) {
  const { height } = useWindowDimensions();
  const [progress] = useState(() => new Animated.Value(open ? 1 : 0));
  const [presented, setPresented] = useState(open);
  const closed = useRef(onClosed);
  useEffect(() => {
    closed.current = onClosed;
  });
  const lastOpen = useRef(open);
  useEffect(() => {
    if (lastOpen.current === open) return;
    lastOpen.current = open;
    if (open) setPresented(true);
    const config = reduceMotion
      ? { duration: motion.duration.base }
      : {
          duration: open ? motion.duration.slow : motion.duration.base,
          easing: open
            ? Easing.bezier(...motion.easing.enter)
            : Easing.bezier(...motion.easing.exit),
        };
    Animated.timing(progress, { toValue: open ? 1 : 0, ...config, useNativeDriver: true }).start(
      ({ finished }) => {
        if (finished && !open) {
          setPresented(false);
          closed.current?.();
        }
      },
    );
  }, [open, reduceMotion, progress]);
  useEffect(
    () => () => {
      progress.stopAnimation();
    },
    [progress],
  );

  const scale = reduceMotion
    ? 1
    : progress.interpolate({
        inputRange: [0, 1],
        outputRange: [1, motion.behindSheetScale],
        extrapolate: "clamp",
      });
  const slide = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [height, 0],
    extrapolate: "clamp",
  });

  return (
    <View style={styles.fill}>
      <Animated.View
        style={[styles.behind, { transform: [{ scale }] }]}
        accessibilityElementsHidden={open}
        importantForAccessibility={open ? "no-hide-descendants" : "auto"}
        testID={`${testID}-behind`}
      >
        {children}
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.dim, { opacity: progress }]}
        testID={`${testID}-dim`}
      />
      {presented ? (
        <Animated.View
          pointerEvents={open ? "auto" : "none"}
          style={[
            StyleSheet.absoluteFill,
            styles.panel,
            reduceMotion ? { opacity: progress } : { transform: [{ translateY: slide }] },
          ]}
          testID={`${testID}-panel`}
        >
          {panel}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  behind: { flex: 1, backgroundColor: color.surface.base },
  dim: { backgroundColor: color.overlay.backdrop },
  panel: { backgroundColor: color.surface.base },
});
