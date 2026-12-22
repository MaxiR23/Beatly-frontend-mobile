// INFO: the only importer of expo-glass-effect: native glass on iOS 26+, a
// solid raised surface elsewhere; every floating surface and the iOS sheet are drawn with it. A tint colors the glass, or on the solid surface lies over it flat under a color.overlay.onImage filter; on Android the solid barRect (the mini player) casts the lighter shadow.control (ADR 043).
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { radius } from "../tokens/radius.ts";
import { shadow } from "../tokens/shadow.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { ColorFade } from "./ColorFade.tsx";
import { isAndroidVariant } from "./platform.ts";

interface GlassSurfaceProps {
  variant: "bar" | "barRect" | "strip" | "stripRect" | "sheet" | "circle";
  children: ReactNode;
  // A runtime color (a cover's color from the backend) over the surface; null or unset keeps it neutral.
  tint?: string | null;
  // The tint fades in when it arrives after mount, unless this is on.
  reduceMotion?: boolean;
  testID?: string;
}

// The glass test: native glass exists on iOS 26 and later only; the Android branches use isAndroidVariant (ADR 027).
export function isGlassAvailable(): boolean {
  return Platform.OS === "ios" && isLiquidGlassAvailable();
}

export function GlassSurface({
  variant,
  children,
  tint,
  reduceMotion = false,
  testID,
}: GlassSurfaceProps) {
  const shape = styles[variant];

  if (isGlassAvailable()) {
    return (
      <GlassView
        glassEffectStyle="regular"
        style={shape}
        {...(typeof tint === "string" ? { tintColor: tint } : {})}
        testID={testID}
      >
        {children}
      </GlassView>
    );
  }

  return (
    <View
      style={[
        shape,
        styles.fallback,
        variant === "barRect" && isAndroidVariant() && styles.lightShadow,
      ]}
      testID={testID}
    >
      <ColorFade
        color={tint ?? null}
        reduceMotion={reduceMotion}
        style={[StyleSheet.absoluteFill, { borderRadius: shape.borderRadius }]}
        testID={testID === undefined ? undefined : `${testID}-tint`}
      >
        {(c) => (
          <>
            <View
              style={[
                StyleSheet.absoluteFill,
                { borderRadius: shape.borderRadius, backgroundColor: c },
              ]}
            />
            {/* The dark filter: a loud cover color does not stand out. */}
            <View
              style={[
                StyleSheet.absoluteFill,
                { borderRadius: shape.borderRadius, backgroundColor: color.overlay.onImage },
              ]}
            />
          </>
        )}
      </ColorFade>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    borderRadius: radius.full,
    padding: spacing.xs,
    gap: spacing.xs,
  },
  // The Android mini player: the bar with small corners instead of the pill (issue 154).
  barRect: {
    flexDirection: "row",
    borderRadius: radius.sm,
    padding: spacing.xs,
    gap: spacing.xs,
  },
  // The status strip (iOS): one line about the connection or a failed track, a capsule above the mini player or the tab bar.
  strip: {
    flexDirection: "row",
    alignItems: "center",
    height: layout.statusStripHeight,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  // The status strip on Android: the same strip with small corners.
  stripRect: {
    flexDirection: "row",
    alignItems: "center",
    height: layout.statusStripHeight,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  // The iOS Sheet: attached to the bottom and side edges like the system sheet, so only the top corners round; a corner key wins over borderRadius in RN and in the glass view.
  sheet: {
    alignSelf: "stretch",
    flexShrink: 1,
    borderRadius: radius.xl,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    padding: spacing.xl,
  },
  circle: {
    width: layout.controlHeight,
    height: layout.controlHeight,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  fallback: {
    backgroundColor: color.surface.raised,
    borderWidth: border.width,
    borderColor: color.surface.border,
    ...shadow.floating,
  },
  // Every key of shadow.floating is overridden.
  lightShadow: shadow.control,
});
