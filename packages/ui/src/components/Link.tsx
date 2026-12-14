// INFO: inline pressable text, nested inside a Text, in the primary tone or the one the caller passes; the caller passes the label translated.
import { Text as NativeText } from "react-native";

import { maxFontScale, typography } from "../tokens/typography.ts";
import { toneColor, type Tone } from "./tone.ts";

interface LinkProps {
  label: string;
  onPress: () => void;
  tone?: Tone;
}

export function Link({ label, onPress, tone = "primary" }: LinkProps) {
  return (
    <NativeText
      accessibilityRole="link"
      onPress={onPress}
      maxFontSizeMultiplier={maxFontScale}
      style={[typography.link, { color: toneColor[tone] }]}
    >
      {label}
    </NativeText>
  );
}
