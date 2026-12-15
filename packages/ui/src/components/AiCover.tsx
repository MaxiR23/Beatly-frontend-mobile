// INFO: the cover of an AI playlist, drawn without images from its family, its hue shift and its title: the family's gradient and shapes (aiCover tokens), the Beatly bars logo top left (layout.logoBars, static, in the ink at aiCover.logo.opacity, labelled with mark) and the title at the bottom in the family's ink. The hue shifts the colors of the background and the shapes only, never the ink of the title or the logo. `size` is the cover's side; the text and every shape are shares of it. animate && !reduceMotion plays the family's entrance (one timeline on the native driver, the energia line on the JS driver) and then calls onEntered; animate && reduceMotion fades the whole cover in over aiCover.reducedFade; !animate is at rest from the first frame, which lists use.
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";

import { aiCover, type AiCoverFamily } from "../tokens/aiCover.ts";
import { color } from "../tokens/color.ts";
import { radius } from "../tokens/radius.ts";
import { layout } from "../tokens/spacing.ts";
import { GradientFill, StrokePath } from "./GradientFill.tsx";
import { clearAlpha, rotateHue } from "./hueShift.ts";

interface AiCoverProps {
  family: AiCoverFamily;
  // Degrees, -30 to 30, as the AI chose.
  hue: number;
  title: string;
  // The translated "Beatly": the logo's accessibility label.
  mark: string;
  size: number;
  animate: boolean;
  reduceMotion: boolean;
  onEntered?: () => void;
  testID?: string;
}

type Bezier = readonly [number, number, number, number];
const curve = (points: Bezier) => Easing.bezier(points[0], points[1], points[2], points[3]);

// The entrance's one clock, in ms, and what the shapes read from it.
interface Scene {
  t: Animated.Value;
  size: number;
  tint: (value: string) => string;
}

// A value moving between two numbers inside [delay, delay + duration] of the clock, holding both ends.
function span(
  { t }: Scene,
  delay: number,
  duration: number,
  range: readonly [number, number],
  easing?: Bezier,
) {
  return t.interpolate({
    inputRange: [delay, delay + duration],
    outputRange: [range[0], range[1]],
    extrapolate: "clamp",
    ...(easing ? { easing: curve(easing) } : {}),
  });
}

// A value through keyframes ({ at: share of the duration, value }) inside [delay, delay + duration].
function keys(
  { t }: Scene,
  delay: number,
  duration: number,
  frames: readonly { at: number; value: number }[],
  easing?: Bezier,
) {
  return t.interpolate({
    inputRange: frames.map((frame) => delay + frame.at * duration),
    outputRange: frames.map((frame) => frame.value),
    extrapolate: "clamp",
    ...(easing ? { easing: curve(easing) } : {}),
  });
}

const box = (size: number, left: number, top: number, width: number, height: number) =>
  ({
    position: "absolute",
    left: left * size,
    top: top * size,
    width: width * size,
    height: height * size,
  }) as const;

const clip = { overflow: "hidden", borderRadius: radius.full } as const;

function Energia({ scene, draw }: { scene: Scene; draw: Animated.Value }) {
  const { size, tint } = scene;
  const { line, dot } = aiCover.families.energia;
  const dotStyle = {
    opacity: keys(scene, dot.delay, dot.duration, [
      { at: 0, value: 0 },
      { at: dot.hiddenUntil, value: 0 },
      { at: dot.peakAt, value: 1 },
      { at: 1, value: 1 },
    ]),
    transform: [
      {
        scale: keys(
          scene,
          dot.delay,
          dot.duration,
          [
            { at: 0, value: 0 },
            { at: dot.hiddenUntil, value: 0 },
            { at: dot.peakAt, value: dot.peakScale },
            { at: 1, value: 1 },
          ],
          dot.easing,
        ),
      },
    ],
  };
  return (
    <>
      <StrokePath
        d={line.path}
        strokeWidth={line.underWidth}
        color={tint(line.underColor)}
        pathLength={line.pathLength}
        progress={draw}
      />
      <StrokePath
        d={line.path}
        strokeWidth={line.width}
        color={tint(line.color)}
        pathLength={line.pathLength}
        progress={draw}
      />
      <Animated.View
        style={[
          box(size, dot.left, dot.top, dot.size, dot.size),
          clip,
          { backgroundColor: tint(dot.color) },
          dotStyle,
        ]}
      />
    </>
  );
}

function Calma({ scene }: { scene: Scene }) {
  const { size, tint } = scene;
  const family = aiCover.families.calma;
  return family.orbs.map((orb, index) => {
    const own = orb.size * size;
    const grow = span(scene, orb.growDelay, family.grow.duration, [0, 1], family.grow.easing);
    const drift = (to: number) =>
      span(scene, orb.driftDelay, family.drift.duration, [0, to], family.drift.easing);
    const tinted = tint(orb.color);
    return (
      <Animated.View
        key={index}
        style={[
          box(size, orb.left, orb.top, orb.size, orb.size),
          clip,
          {
            opacity: grow,
            transform: [
              { translateX: drift(orb.driftX * own) },
              { translateY: drift(orb.driftY * own) },
              { scale: grow },
              {
                scale: span(
                  scene,
                  orb.driftDelay,
                  family.drift.duration,
                  [1, orb.driftScale],
                  family.drift.easing,
                ),
              },
            ],
          },
        ]}
      >
        <GradientFill
          kind="radial"
          colorStops={[
            { color: tinted, offset: 0 },
            { color: clearAlpha(tinted), offset: family.fadeAt },
          ]}
        />
      </Animated.View>
    );
  });
}

function Fiesta({ scene }: { scene: Scene }) {
  const { size, tint } = scene;
  const family = aiCover.families.fiesta;
  return family.rings.map((ring, index) => {
    const grow = span(scene, ring.delay, family.grow.duration, [0, 1], family.grow.easing);
    return (
      <Animated.View
        key={index}
        style={[
          box(size, ring.left, ring.top, ring.size, ring.size),
          {
            borderRadius: radius.full,
            borderWidth: family.ringWidth,
            borderColor: tint(ring.color),
            opacity: grow,
            transform: [{ scale: grow }],
          },
        ]}
      />
    );
  });
}

function Nostalgia({ scene }: { scene: Scene }) {
  const { size, tint } = scene;
  const { sun, stripes, stripeEnter } = aiCover.families.nostalgia;
  const rise = span(scene, 0, sun.duration, [0, 1], sun.easing);
  return (
    <>
      <Animated.View
        style={[
          box(size, sun.left, sun.top, sun.size, sun.size),
          clip,
          {
            opacity: rise,
            transform: [
              {
                translateY: rise.interpolate({
                  inputRange: [0, 1],
                  outputRange: [sun.rise * sun.size * size, 0],
                }),
              },
            ],
          },
        ]}
      >
        <GradientFill colors={[tint(sun.from), tint(sun.to)]} direction="vertical" />
      </Animated.View>
      {stripes.map((stripe, index) => (
        <Animated.View
          key={index}
          style={[
            box(size, 0, stripe.top, 1, stripe.height),
            {
              backgroundColor: tint(stripe.color),
              transform: [
                {
                  scaleX: span(
                    scene,
                    stripe.delay,
                    stripeEnter.duration,
                    [0, 1],
                    stripeEnter.easing,
                  ),
                },
              ],
            },
          ]}
        />
      ))}
    </>
  );
}

// A neon tube: the glow as wider shapes behind the tube, all following the flicker.
function Tube({
  scene,
  delay,
  duration,
  left,
  top,
  width,
  height,
  stroke,
  glow,
  ring,
  tubeColor,
}: {
  scene: Scene;
  delay: number;
  duration: number;
  left: number;
  top: number;
  width: number;
  height: number;
  stroke: number;
  glow: readonly { color: string; spread: number; opacity: number }[];
  ring: boolean;
  tubeColor: string;
}) {
  const { size, tint } = scene;
  const { flicker } = aiCover.families.noche;
  const flick = (scale: number) =>
    keys(
      scene,
      delay,
      duration,
      flicker.map((frame) => ({ at: frame.at, value: frame.opacity * scale })),
    );
  const shape = (extra: number, extraStroke: number, tinted: string, opacity: number) => ({
    position: "absolute" as const,
    left: left * size - extra,
    top: top * size - extra,
    width: width * size + 2 * extra,
    height: height * size + 2 * extra,
    borderRadius: radius.full,
    opacity: flick(opacity),
    ...(ring
      ? { borderWidth: stroke + extraStroke, borderColor: tinted }
      : { backgroundColor: tinted }),
  });
  return (
    <>
      {glow.map((layer, index) => (
        <Animated.View
          key={index}
          style={shape(layer.spread, layer.spread, tint(layer.color), layer.opacity)}
        />
      ))}
      <Animated.View style={shape(0, 0, tint(tubeColor), 1)} />
    </>
  );
}

function Noche({ scene }: { scene: Scene }) {
  const { size, tint } = scene;
  const { haze, ring, line } = aiCover.families.noche;
  const tinted = tint(haze.color);
  return (
    <>
      <Animated.View
        style={[
          box(size, haze.left, haze.top, haze.width, haze.height),
          { opacity: span(scene, haze.delay, haze.duration, [0, 1], haze.easing) },
        ]}
      >
        <GradientFill
          kind="radial"
          colorStops={[
            { color: tinted, offset: 0 },
            { color: clearAlpha(tinted), offset: haze.fadeAt },
          ]}
          cx={haze.cx}
          cy={haze.cy}
          rx={haze.rx}
          ry={haze.ry}
        />
      </Animated.View>
      <Tube
        scene={scene}
        ring
        tubeColor={ring.color}
        delay={ring.delay}
        duration={ring.duration}
        left={ring.left}
        top={ring.top}
        width={ring.size}
        height={ring.size}
        stroke={ring.width}
        glow={ring.glow}
      />
      <Tube
        scene={scene}
        ring={false}
        tubeColor={line.color}
        delay={line.delay}
        duration={line.duration}
        left={line.left}
        top={line.top}
        width={line.width}
        height={line.height / size}
        stroke={0}
        glow={line.glow}
      />
    </>
  );
}

function Melancolia({ scene }: { scene: Scene }) {
  const { size, tint } = scene;
  const { light, clouds, cloudFadeAt, cloudEasing } = aiCover.families.melancolia;
  const lit = tint(light.color);
  return (
    <>
      <Animated.View
        style={[
          box(size, light.left, light.top, light.size, light.size),
          clip,
          { opacity: span(scene, light.delay, light.duration, [0, 1], light.easing) },
        ]}
      >
        <GradientFill
          kind="radial"
          colorStops={[
            { color: lit, offset: 0 },
            { color: clearAlpha(lit), offset: light.fadeAt },
          ]}
        />
      </Animated.View>
      {clouds.map((cloud, index) => {
        const enterValue = span(scene, cloud.delay, cloud.duration, [0, 1], cloudEasing);
        const tinted = tint(cloud.color);
        return (
          <Animated.View
            key={index}
            style={[
              box(size, cloud.left, cloud.top, cloud.width, cloud.height),
              clip,
              {
                opacity: enterValue,
                transform: [
                  {
                    translateX: enterValue.interpolate({
                      inputRange: [0, 1],
                      outputRange: [cloud.from * cloud.width * size, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <GradientFill
              kind="radial"
              colorStops={[
                { color: tinted, offset: 0 },
                { color: clearAlpha(tinted), offset: cloudFadeAt },
              ]}
            />
          </Animated.View>
        );
      })}
    </>
  );
}

function Calle({ scene }: { scene: Scene }) {
  const { size, tint } = scene;
  const family = aiCover.families.calle;
  return family.bars.map((bar, index) => (
    <Animated.View
      key={index}
      style={[
        box(size, bar.left, bar.top, family.barWidth, bar.height),
        {
          borderRadius: family.barRadius,
          overflow: "hidden",
          transform: [
            {
              scaleY: keys(
                scene,
                family.firstDelay + family.stagger * index,
                family.duration,
                family.scaleKeyframes.map((frame) => ({ at: frame.at, value: frame.scale })),
                family.easing,
              ),
            },
          ],
        },
      ]}
    >
      <GradientFill colors={[tint(family.barFrom), tint(family.barTo)]} direction="vertical" />
    </Animated.View>
  ));
}

function Verano({ scene }: { scene: Scene }) {
  const { size, tint } = scene;
  const { ray, rays } = aiCover.families.verano;
  const length = ray.length * size;
  return rays.map((one, index) => (
    <Animated.View
      key={index}
      style={[
        box(size, ray.left, ray.top, ray.length, ray.thickness),
        {
          backgroundColor: tint(ray.color),
          opacity: span(scene, one.delay, ray.duration, [0, 1], ray.easing),
          // A rotation about the left end: shift half the length, rotate, shift back.
          transform: [
            { translateX: -length / 2 },
            { rotate: `${String(one.degrees)}deg` },
            { translateX: length / 2 },
          ],
        },
      ]}
    />
  ));
}

export function AiCover({
  family,
  hue,
  title,
  mark,
  size,
  animate,
  reduceMotion,
  onEntered,
  testID,
}: AiCoverProps) {
  const spec = aiCover.families[family];
  const { text } = aiCover;
  const entrance = animate && !reduceMotion;
  const [t] = useState(() => new Animated.Value(entrance ? 0 : spec.total));
  const [draw] = useState(() => new Animated.Value(entrance ? 0 : 1));
  const [fade] = useState(() => new Animated.Value(animate && reduceMotion ? 0 : 1));
  const [titleHeight, setTitleHeight] = useState(size * text.titleShare * text.lineHeight);
  const entered = useRef(onEntered);
  useEffect(() => {
    entered.current = onEntered;
  }, [onEntered]);

  useEffect(() => {
    if (!animate) return;
    if (reduceMotion) {
      const run = Animated.timing(fade, {
        toValue: 1,
        duration: aiCover.reducedFade,
        useNativeDriver: true,
      });
      run.start(({ finished }) => {
        if (finished) entered.current?.();
      });
      return () => {
        run.stop();
      };
    }
    const clock = Animated.timing(t, {
      toValue: spec.total,
      duration: spec.total,
      easing: (x) => Easing.linear(x),
      useNativeDriver: true,
    });
    const line =
      family === "energia"
        ? Animated.timing(draw, {
            toValue: 1,
            duration: aiCover.families.energia.line.duration,
            delay: aiCover.families.energia.line.delay,
            easing: curve(aiCover.families.energia.line.easing),
            useNativeDriver: false,
          })
        : null;
    clock.start(({ finished }) => {
      if (finished) entered.current?.();
    });
    line?.start();
    return () => {
      clock.stop();
      line?.stop();
    };
  }, [animate, reduceMotion, family, spec.total, t, draw, fade]);

  const scene: Scene = { t, size, tint: (value) => rotateHue(value, hue) };
  const fontSize = size * text.titleShare;
  const inset = size * text.insetShare;
  const titleEnter = aiCover.titleEnter;
  const markEnter = aiCover.markEnter;
  const { logo } = aiCover;
  const bars = layout.logoBars;
  const unit = (size * logo.widthShare) / ((bars.lengths.length - 1) * bars.pitch + bars.width);

  return (
    <Animated.View
      testID={testID}
      accessible
      accessibilityLabel={title}
      style={[
        { width: size, height: size, borderRadius: radius.sm, overflow: "hidden" },
        { backgroundColor: color.surface.base, opacity: fade },
      ]}
    >
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: span(
                scene,
                0,
                aiCover.backgroundEnter.duration,
                [0, 1],
                aiCover.backgroundEnter.easing,
              ),
            },
          ]}
        >
          <GradientFill
            angle={spec.angle}
            colorStops={spec.stops.map((stop) => ({
              color: scene.tint(stop.color),
              offset: stop.offset,
            }))}
          />
        </Animated.View>
        {family === "energia" ? <Energia scene={scene} draw={draw} /> : null}
        {family === "calma" ? <Calma scene={scene} /> : null}
        {family === "fiesta" ? <Fiesta scene={scene} /> : null}
        {family === "nostalgia" ? <Nostalgia scene={scene} /> : null}
        {family === "noche" ? <Noche scene={scene} /> : null}
        {family === "melancolia" ? <Melancolia scene={scene} /> : null}
        {family === "calle" ? <Calle scene={scene} /> : null}
        {family === "verano" ? <Verano scene={scene} /> : null}
        <Animated.View
          testID="ai-cover-logo"
          accessibilityLabel={mark}
          style={{
            position: "absolute",
            left: inset,
            top: size * logo.topShare,
            width: size * logo.widthShare,
            height: size * logo.heightShare,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: (bars.pitch - bars.width) * unit,
            opacity: span(scene, markEnter.delay, markEnter.duration, [0, logo.opacity]),
          }}
        >
          {bars.lengths.map((length, index) => (
            <View
              key={`bar-${String(index)}`}
              testID="ai-cover-logo-bar"
              style={{
                width: bars.width * unit,
                // A round cap adds half the bar's width at each end, as in BeatlyLogo.
                height: (length + bars.width) * unit,
                borderRadius: radius.full,
                backgroundColor: spec.ink,
              }}
            />
          ))}
        </Animated.View>
        <Animated.View
          onLayout={(event: LayoutChangeEvent) => {
            setTitleHeight(event.nativeEvent.layout.height);
          }}
          style={{
            position: "absolute",
            left: inset,
            right: inset,
            bottom: inset,
            opacity: span(scene, titleEnter.delay, titleEnter.duration, [0, 1], titleEnter.easing),
            transform: [
              {
                translateY: span(
                  scene,
                  titleEnter.delay,
                  titleEnter.duration,
                  [titleEnter.from * titleHeight, 0],
                  titleEnter.easing,
                ),
              },
            ],
          }}
        >
          <Text
            allowFontScaling={false}
            numberOfLines={text.titleLines}
            style={{
              fontSize,
              lineHeight: fontSize * text.lineHeight,
              fontWeight: text.weight,
              letterSpacing: fontSize * text.letterSpacing,
              color: spec.ink,
            }}
          >
            {title}
          </Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}
