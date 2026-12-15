// INFO: its children leave when leaving turns true: they fade out and rise motion.detailCascade.offset over motion.aiChat.leave ms on motion.easing.exit, on the native driver, and onLeft is called once when that run finishes (never when it was stopped or the component unmounted). Under reduce motion they only fade over the same time. While leaving it takes no touches. When leaving turns false again the children are back at rest (a "New conversation" that did nothing). The caller passes the children's own layout (gap) through style.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, type StyleProp, type ViewStyle } from "react-native";

import { motion } from "../tokens/motion.ts";

interface LeaveUpProps {
  leaving: boolean;
  reduceMotion: boolean;
  onLeft: () => void;
  // The layout of the children (a gap, a flex): this component adds only the motion.
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  testID?: string;
}

export function LeaveUp({
  leaving,
  reduceMotion,
  onLeft,
  style,
  children,
  testID = "leave-up",
}: LeaveUpProps) {
  const [gone] = useState(() => new Animated.Value(0));
  const latest = useRef(onLeft);
  useEffect(() => {
    latest.current = onLeft;
  });

  useEffect(() => {
    if (!leaving) {
      gone.setValue(0);
      return;
    }
    // A stopped run never reports its end, whatever the driver says.
    let live = true;
    const run = Animated.timing(gone, {
      toValue: 1,
      duration: motion.aiChat.leave,
      easing: Easing.bezier(...motion.easing.exit),
      useNativeDriver: true,
    });
    run.start(({ finished }) => {
      if (finished && live) latest.current();
    });
    return () => {
      live = false;
      run.stop();
    };
  }, [leaving, gone]);

  return (
    <Animated.View
      testID={testID}
      pointerEvents={leaving ? "none" : "auto"}
      style={[
        style,
        {
          opacity: gone.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: reduceMotion
            ? []
            : [
                {
                  translateY: gone.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, -motion.detailCascade.offset],
                  }),
                },
              ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
