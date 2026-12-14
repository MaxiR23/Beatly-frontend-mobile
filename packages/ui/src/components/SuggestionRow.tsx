// INFO: a suggestion of the chat's empty state: a tag in the AI's accent in a fixed-width column, then the label that is sent when it is pressed; at least control height, bordered on the raised surface; its accessible name is the tag and the label.
import { Pressable, StyleSheet, View } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { Text } from "./Text.tsx";
import { pressFeedback } from "./pressFeedback.ts";

interface SuggestionRowProps {
  tag: string;
  label: string;
  onPress: () => void;
  testID?: string;
}

export function SuggestionRow({ tag, label, onPress, testID }: SuggestionRowProps) {
  const press = pressFeedback();
  return (
    <Pressable
      android_ripple={press.android_ripple}
      accessibilityRole="button"
      accessibilityLabel={`${tag}, ${label}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, press.style(pressed)]}
      testID={testID}
    >
      <View style={styles.tag}>
        <Text variant="label" tone="aiAccent">
          {tag}
        </Text>
      </View>
      <View style={styles.label}>
        <Text>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: layout.controlHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: border.width,
    borderColor: color.surface.border,
    backgroundColor: color.surface.raised,
  },
  tag: { minWidth: layout.aiTag },
  label: { flex: 1 },
});
