// INFO: its child's height and opacity go to 0 when collapsed turns true, over motion.aiHistory.collapse on motion.easing.exit (the opacity reaches 0 at 0.4 of the run), and come back when it turns false (motion.easing.enter). The height runs on the JS driver from the measured height, the opacity on the native driver; at rest open it sets no height, so the child lays out freely. Under reduce motion only the opacity runs and the height snaps at the end of it. Hidden from assistive technology and from touches while collapsed or collapsing, and visible again once it is back.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet } from "react-native";

import { motion } from "../tokens/motion.ts";

interface CollapseProps {
  collapsed: boolean;
  reduceMotion: boolean;
  children: ReactNode;
  testID?: string;
}

// The share of the run at which the opacity reaches 0 (the design's 40%).
const FADE_SHARE = 0.4;

export function Collapse({
  collapsed,
  reduceMotion,
  children,
  testID = "collapse",
}: CollapseProps) {
  // 1 is open, 0 is collapsed.
  const [fade] = useState(() => new Animated.Value(collapsed ? 0 : 1));
  const [height] = useState(() => new Animated.Value(0));
  // The child's own height, written by its layout and read when a run starts.
  const measured = useRef(0);
  // The target of the last run (or the mount): a run starts only when collapsed differs.
  const target = useRef(collapsed);
  // "open": no fixed height; "moving" and "collapsed": the height is fixed.
  const [phase, setPhase] = useState<"open" | "moving" | "collapsed">(
    collapsed ? "collapsed" : "open",
  );

  useEffect(() => {
    if (target.current === collapsed) return;
    target.current = collapsed;
    const [x1, y1, x2, y2] = collapsed ? motion.easing.exit : motion.easing.enter;
    const easing = Easing.bezier(x1, y1, x2, y2);
    const duration = motion.aiHistory.collapse;
    let live = true;
    setPhase("moving");
    const opacity = Animated.timing(fade, {
      toValue: collapsed ? 0 : 1,
      duration: reduceMotion ? duration : duration * (collapsed ? FADE_SHARE : 1),
      easing,
      useNativeDriver: true,
    });
    const run = reduceMotion
      ? opacity
      : Animated.parallel([
          opacity,
          Animated.timing(height, {
            toValue: collapsed ? 0 : measured.current,
            duration,
            easing,
            useNativeDriver: false,
          }),
        ]);
    height.setValue(collapsed || reduceMotion ? measured.current : 0);
    run.start(({ finished }) => {
      if (!finished || !live) return;
      setPhase(collapsed ? "collapsed" : "open");
    });
    return () => {
      live = false;
      run.stop();
    };
  }, [collapsed, reduceMotion, fade, height]);

  const hidden = collapsed || phase !== "open";
  return (
    <Animated.View
      testID={testID}
      style={[
        styles.outer,
        phase === "open" ? null : phase === "collapsed" ? styles.zero : { height },
      ]}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      accessibilityElementsHidden={hidden}
      pointerEvents={hidden ? "none" : "auto"}
    >
      <Animated.View
        testID={`${testID}-inner`}
        style={{ opacity: fade }}
        onLayout={(event) => {
          measured.current = event.nativeEvent.layout.height;
        }}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outer: { overflow: "hidden" },
  zero: { height: 0 },
});
