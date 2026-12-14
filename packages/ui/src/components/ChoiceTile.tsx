// INFO: one tile of a small set of exclusive choices drawn side by side (the mood of the AI session feedback sheet): a glyph over its label, layout.moodTile tall, radius.md, on color.surface.raised with a border.width color.surface.border outline; the chosen one has a border.widthFocused color.ai.accent outline over the color.ai.selected fill; a radio for assistive technology.
import { Pressable, StyleSheet } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { Text } from "./Text.tsx";
import { pressFeedback } from "./pressFeedback.ts";

interface ChoiceTileProps {
  icon: IconName;
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}

export function ChoiceTile({ icon, label, selected, onPress, testID }: ChoiceTileProps) {
  const press = pressFeedback();
  return (
    <Pressable
      android_ripple={press.android_ripple}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        selected ? styles.selected : styles.resting,
        press.style(pressed),
      ]}
      testID={testID}
    >
      <Icon name={icon} size="xl" />
      <Text variant="rowTitle">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    height: layout.moodTile,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
  },
  resting: {
    borderWidth: border.width,
    borderColor: color.surface.border,
    backgroundColor: color.surface.raised,
  },
  selected: {
    borderWidth: border.widthFocused,
    borderColor: color.ai.accent,
    backgroundColor: color.ai.selected,
  },
});
