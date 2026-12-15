// INFO: the AI's mark: a rounded square (radius.sm) of color.surface.control, the header's (layout.aiMark) or the track menu row's (layout.aiRowBadge), with the sparkles glyph at icon.size.sm drawn in the color.ai.mark diagonal gradient (the glyph masks the gradient); an optional overlay drawn over the fill and under the glyph, clipped by the square (the row's shine), and an optional animated style on the glyph (the row's pop). Decorative: assistive technology skips it. See docs/design/ai/README.md.
import type { ComponentProps, ReactNode } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { color } from "../tokens/color.ts";
import { icon } from "../tokens/icon.ts";
import { radius } from "../tokens/radius.ts";
import { layout } from "../tokens/spacing.ts";
import { AlphaMask } from "./AlphaMask.tsx";
import { GradientFill } from "./GradientFill.tsx";
import { Icon } from "./Icon.tsx";

interface AiMarkProps {
  size?: "header" | "row";
  overlay?: ReactNode;
  sparkleStyle?: ComponentProps<typeof Animated.View>["style"];
  testID?: string;
}

export function AiMark({
  size = "header",
  overlay,
  sparkleStyle,
  testID = "ai-mark",
}: AiMarkProps) {
  const side = size === "row" ? layout.aiRowBadge : layout.aiMark;
  return (
    <View
      testID={testID}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.square, { width: side, height: side }]}
    >
      {overlay}
      <Animated.View testID="ai-mark-sparkle" style={[styles.sparkle, sparkleStyle]}>
        <AlphaMask mask={<Icon name="sparkles" size="sm" />}>
          <GradientFill direction="diagonal" colors={color.ai.mark} />
        </AlphaMask>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  square: {
    borderRadius: radius.sm,
    overflow: "hidden",
    backgroundColor: color.surface.control,
    alignItems: "center",
    justifyContent: "center",
  },
  sparkle: { width: icon.size.sm, height: icon.size.sm },
});
