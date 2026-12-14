// INFO: the track menu's highlighted AI row: a badge with the AI's gradient and sparkles, a title over a subtitle, on a violet fill. With animate (and not under reduce motion) it plays its first-time animation once, from motion.aiIntro, all on the native driver: the icon spins in and settles, a shine crosses the badge, a violet ring pulses out of it twice, three small stars twinkle at its corners and the fill rises to a peak and settles; onAnimationStart is called as it starts, and the animation runs to its end even if animate turns false meanwhile (the caller marks it seen). Without animate, or under reduce motion, everything rests: no ring, no shine, no stars, the resting fill. The Android ripple is replaced by the iOS fade so the pulse ring is not clipped.
import { useEffect, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, View } from "react-native";

import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { FillPath, GradientFill } from "./GradientFill.tsx";
import { Icon } from "./Icon.tsx";
import { Text } from "./Text.tsx";
import { pressFeedback } from "./pressFeedback.ts";

// The four-point star of the design, in a 24 box.
const STAR = "M12 0l3 9 9 3-9 3-3 9-3-9-9-3 9-3z";
const SHINE_STOPS = [0, 0.5, 1] as const;

interface AskAiRowProps {
  title: string;
  subtitle: string;
  animate: boolean;
  reduceMotion: boolean;
  onAnimationStart?: () => void;
  onPress: () => void;
  testID?: string;
}

export function AskAiRow({
  title,
  subtitle,
  animate,
  reduceMotion,
  onAnimationStart,
  onPress,
  testID,
}: AskAiRowProps) {
  const intro = motion.aiIntro;
  const press = pressFeedback({ android: "fade" });
  // Resting values: the icon settled, the fill at rest, no pulse, no twinkle.
  const [pop] = useState(() => new Animated.Value(1));
  const [glow] = useState(() => new Animated.Value(0));
  const [shine] = useState(() => new Animated.Value(0));
  const [twinkles] = useState(() => intro.stars.delays.map(() => new Animated.Value(0)));
  const [fill] = useState(() => new Animated.Value(1));
  // Once the animation is due it stays due: the caller marks it seen when it starts, which turns animate off.
  const [due, setDue] = useState(false);
  if (animate && !reduceMotion && !due) setDue(true);
  const playing = due && !reduceMotion;

  useEffect(() => {
    if (!playing) return;
    pop.setValue(0);
    glow.setValue(0);
    shine.setValue(0);
    fill.setValue(0);
    twinkles.forEach((twinkle) => {
      twinkle.setValue(0);
    });
    const run = Animated.parallel([
      Animated.sequence([
        Animated.delay(intro.pop.delay),
        Animated.timing(pop, {
          toValue: 1,
          duration: intro.pop.duration,
          easing: Easing.bezier(...intro.pop.easing),
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.delay(intro.glow.delay),
        Animated.loop(
          Animated.timing(glow, {
            toValue: 1,
            duration: intro.glow.duration,
            useNativeDriver: true,
          }),
          { iterations: intro.glow.repeat },
        ),
      ]),
      Animated.sequence([
        Animated.delay(intro.shine.delay),
        Animated.timing(shine, {
          toValue: 1,
          duration: intro.shine.duration,
          easing: Easing.bezier(...intro.shine.easing),
          useNativeDriver: true,
        }),
      ]),
      ...twinkles.map((twinkle, index) =>
        Animated.sequence([
          Animated.delay(intro.stars.delays[index] ?? 0),
          Animated.timing(twinkle, {
            toValue: 1,
            duration: intro.stars.duration,
            useNativeDriver: true,
          }),
        ]),
      ),
      Animated.sequence([
        Animated.delay(intro.highlight.delay),
        Animated.timing(fill, {
          toValue: 1,
          duration: intro.highlight.duration,
          useNativeDriver: true,
        }),
      ]),
    ]);
    onAnimationStart?.();
    run.start();
    return () => {
      run.stop();
    };
    // The callback is the caller's and changes with its render; the animation starts once it is due.
  }, [playing]);

  const bandWidth = layout.aiRowBadge * intro.shine.widthShare;
  const ringScale = 1 + (2 * intro.glow.spread) / layout.aiRowBadge;

  return (
    <Pressable
      android_ripple={press.android_ripple}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={subtitle}
      onPress={onPress}
      style={({ pressed }) => [styles.row, press.style(pressed)]}
      testID={testID}
    >
      <View style={styles.fillClip} pointerEvents="none">
        <Animated.View
          testID="ask-ai-fill"
          style={[
            styles.fill,
            {
              backgroundColor: color.ai.highlight,
              opacity: fill.interpolate({
                inputRange: [0, intro.highlight.peakAt, 1],
                outputRange: [0, 0, 1],
              }),
            },
          ]}
        />
        <Animated.View
          testID="ask-ai-fill-peak"
          style={[
            styles.fill,
            {
              backgroundColor: color.ai.highlightPeak,
              opacity: fill.interpolate({
                inputRange: [0, intro.highlight.peakAt, 1],
                outputRange: [0, 1, 0],
              }),
            },
          ]}
        />
      </View>
      <View style={styles.badgeSlot}>
        {playing ? (
          <Animated.View
            testID="ask-ai-glow"
            style={[
              styles.badge,
              {
                backgroundColor: color.ai.glow,
                opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                transform: [
                  { scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, ringScale] }) },
                ],
              },
            ]}
          />
        ) : null}
        <View style={styles.badge}>
          <GradientFill direction="diagonal" colors={color.ai.badge} />
          {playing ? (
            <Animated.View
              testID="ask-ai-shine"
              style={[
                styles.shine,
                {
                  width: bandWidth,
                  transform: [
                    {
                      translateX: shine.interpolate({
                        inputRange: [0, 1],
                        outputRange: [intro.shine.from * bandWidth, intro.shine.to * bandWidth],
                      }),
                    },
                    { skewX: `${String(intro.shine.skew)}deg` },
                  ],
                },
              ]}
            >
              <GradientFill
                angle={90}
                colorStops={color.ai.shine.map((stop, index) => ({
                  color: stop,
                  offset: SHINE_STOPS[index] ?? 0,
                }))}
              />
            </Animated.View>
          ) : null}
          <Animated.View
            testID="ask-ai-icon"
            style={{
              opacity: pop.interpolate({
                inputRange: [intro.pop.at[0], intro.pop.at[1], intro.pop.at[3]],
                outputRange: [0, 1, 1],
              }),
              transform: [
                {
                  scale: pop.interpolate({
                    inputRange: [...intro.pop.at],
                    outputRange: [...intro.pop.scales],
                  }),
                },
                {
                  rotate: pop.interpolate({
                    inputRange: [...intro.pop.at],
                    outputRange: intro.pop.rotations.map((degrees) => `${String(degrees)}deg`),
                  }),
                },
              ],
            }}
          >
            <Icon name="sparkles" size="sm" />
          </Animated.View>
        </View>
        {playing
          ? layout.aiStars.map(({ size, ...corner }, index) => {
              const twinkle = twinkles[index];
              if (twinkle === undefined) return null;
              return (
                <Animated.View
                  key={`star-${String(index)}`}
                  testID="ask-ai-star"
                  pointerEvents="none"
                  style={[
                    styles.star,
                    corner,
                    {
                      width: size,
                      height: size,
                      opacity: twinkle.interpolate({
                        inputRange: [0, 0.5, 1],
                        outputRange: [0, 1, 0],
                      }),
                      transform: [
                        {
                          scale: twinkle.interpolate({
                            inputRange: [0, 0.5, 1],
                            outputRange: [intro.stars.minScale, 1, intro.stars.minScale],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <FillPath d={STAR} color={color.ai.stars[index] ?? color.ai.stars[0]} />
                </Animated.View>
              );
            })
          : null}
      </View>
      <View style={styles.text}>
        <Text variant="subtitle" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="meta" tone="secondary" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    // Reaches past the sheet's content padding so the fill sits just outside the icons of the rows around it.
    marginHorizontal: -spacing.sm,
    height: layout.actionRowHeightAndroid,
    paddingHorizontal: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
  },
  fillClip: { ...StyleSheet.absoluteFill, borderRadius: radius.md, overflow: "hidden" },
  fill: StyleSheet.absoluteFill,
  badgeSlot: { width: layout.aiRowBadge, height: layout.aiRowBadge },
  badge: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.sm,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  shine: { position: "absolute", top: 0, bottom: 0, left: 0 },
  star: { position: "absolute" },
  text: { flex: 1, gap: spacing.xxs },
});
