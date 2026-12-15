// INFO: a linear or radial gradient that fills its parent, StrokePath, one stroked line drawn by a progress, FillPath, one filled shape, and LogoBars, the five bars of the Beatly logo as one drawing. The parent supplies the
// size and overflow: "hidden". The only importer of react-native-svg: linear and radial gradient fills, one stroked path, one filled path and the logo bars.
// The svg library drops the alpha of a stop color, so each stop also gets a
// stopOpacity read from the color's own alpha (a transparent stop fades).
// With color and stops it draws one color at the given offsets and opacities (the stop opacity times the color's own alpha).
import { useId, type ReactElement } from "react";
import { Animated, processColor, StyleSheet } from "react-native";
import Svg, {
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
  type StopProps,
} from "react-native-svg";

import { layout } from "../tokens/spacing.ts";

interface GradientStop {
  offset: number;
  opacity: number;
}

interface ColorStop {
  color: string;
  offset: number;
}

// A linear gradient at a CSS angle (0 is up, clockwise) through colors at their own offsets.
interface AngledProps {
  angle: number;
  colorStops: readonly ColorStop[];
}

// A radial gradient: centered and reaching the farthest corner of its parent (CSS `radial-gradient(circle|ellipse)`), unless given the center and the radii as shares of the parent.
interface RadialProps {
  kind: "radial";
  colorStops: readonly ColorStop[];
  cx?: number;
  cy?: number;
  rx?: number;
  ry?: number;
}

type LinearProps = { direction: "diagonal" | "vertical" } & (
  | { colors: readonly [string, string] | readonly [string, string, string] }
  | { color: string; stops: readonly GradientStop[] }
);

type GradientFillProps = LinearProps | AngledProps | RadialProps;

// Distance from the center to the corner of a unit box.
const FARTHEST_CORNER = Math.SQRT1_2;

function alphaOf(color: string): number {
  const packed = processColor(color);
  return typeof packed === "number" ? ((packed >>> 24) & 0xff) / 255 : 1;
}

// "+ 0" turns a negative zero into 0.
const round = (value: number): number => Math.round(value * 10000) / 10000 + 0;

// A CSS angle as the gradient line in a unit box: through the center, as long as the box's projection on that direction.
function lineOf(angle: number) {
  const radians = (angle * Math.PI) / 180;
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  const half = (Math.abs(dx) + Math.abs(dy)) / 2;
  return {
    x1: round(0.5 - dx * half),
    y1: round(0.5 - dy * half),
    x2: round(0.5 + dx * half),
    y2: round(0.5 + dy * half),
  };
}

function colorStopsOf(stops: readonly ColorStop[]): ReactElement<StopProps>[] {
  return stops.map((stop, index) => (
    <Stop
      key={index}
      offset={stop.offset}
      stopColor={stop.color}
      stopOpacity={alphaOf(stop.color)}
    />
  ));
}

export function GradientFill(props: GradientFillProps) {
  const id = useId();

  if ("kind" in props) {
    const { cx = 0.5, cy = 0.5, rx = FARTHEST_CORNER, ry = FARTHEST_CORNER } = props;
    return (
      <Svg style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={id} cx={cx} cy={cy} rx={rx} ry={ry} fx={cx} fy={cy}>
            {colorStopsOf(props.colorStops)}
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    );
  }

  if ("angle" in props) {
    const line = lineOf(props.angle);
    return (
      <Svg style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2}>
            {colorStopsOf(props.colorStops)}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    );
  }

  const x2 = props.direction === "diagonal" ? "1" : "0";
  return (
    <Svg style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2={x2} y2="1">
          {"colors" in props
            ? props.colors.map((color, index) => (
                <Stop
                  key={index}
                  offset={index / (props.colors.length - 1)}
                  stopColor={color}
                  stopOpacity={alphaOf(color)}
                />
              ))
            : props.stops.map((stop, index) => (
                <Stop
                  key={index}
                  offset={stop.offset}
                  stopColor={props.color}
                  stopOpacity={stop.opacity * alphaOf(props.color)}
                />
              ))}
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

interface StrokePathProps {
  // The path in a 100 by 100 box, stretched to the parent.
  d: string;
  strokeWidth: number;
  color: string;
  // The dash length in the box's units: at least the line's own length, so progress 1 shows all of it (the design draws it with a pathLength of 200).
  pathLength: number;
  // 0 draws nothing, 1 the whole line: the dash offset is pathLength x (1 - progress). Driven on the JS thread, svg props cannot use the native driver.
  progress: Animated.Value;
}

export function StrokePath({ d, strokeWidth, color, pathLength, progress }: StrokePathProps) {
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
      <AnimatedPath
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={pathLength}
        strokeDashoffset={progress.interpolate({
          inputRange: [0, 1],
          outputRange: [pathLength, 0],
        })}
      />
    </Svg>
  );
}

interface FillPathProps {
  // The path in a 24 by 24 box, stretched to the parent.
  d: string;
  color: string;
}

export function FillPath({ d, color }: FillPathProps) {
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 24 24" preserveAspectRatio="none">
      <Path d={d} fill={color} />
    </Svg>
  );
}

interface LogoBarsProps {
  color: string;
}

// The five bars of layout.logoBars in one drawing, scaled as a whole to the parent: the viewBox is in logo units and keeps its aspect, so no bar is rounded to a whole pixel. A bar is its length plus a round cap of half its width at each end, as BeatlyLogo draws it.
export function LogoBars({ color }: LogoBarsProps) {
  const { units, width, pitch, lengths } = layout.logoBars;
  const span = (lengths.length - 1) * pitch + width;
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${String(span)} ${String(units)}`}>
      {lengths.map((length, index) => (
        <Rect
          key={index}
          transform={[
            { translateX: index * pitch },
            { translateY: (units - (length + width)) / 2 },
          ]}
          width={width}
          height={length + width}
          rx={width / 2}
          fill={color}
        />
      ))}
    </Svg>
  );
}
