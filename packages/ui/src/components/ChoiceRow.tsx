// INFO: a choice row of a picker sheet (the AI, the model): a title with an optional badge, an optional subtitle, and a check at its end when it is the chosen one; a radio for assistive technology.
import { Pressable, StyleSheet, View } from "react-native";

import { icon } from "../tokens/icon.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { Badge } from "./Badge.tsx";
import { Icon } from "./Icon.tsx";
import { Text } from "./Text.tsx";
import { pressFeedback } from "./pressFeedback.ts";

interface ChoiceRowProps {
  title: string;
  subtitle?: string;
  // A short label after the title, in the AI tone ("Recommended").
  badge?: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}

export function ChoiceRow({
  title,
  subtitle,
  badge,
  selected,
  onPress,
  disabled = false,
  testID,
}: ChoiceRowProps) {
  const press = pressFeedback();
  return (
    <Pressable
      android_ripple={press.android_ripple}
      accessibilityRole="radio"
      accessibilityLabel={title}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, press.style(pressed)]}
      testID={testID}
    >
      <View style={styles.text}>
        <View style={styles.titleLine}>
          <View style={styles.title}>
            <Text variant="subtitle" numberOfLines={1}>
              {title}
            </Text>
          </View>
          {badge !== undefined ? <Badge label={badge} tone="ai" /> : null}
        </View>
        {subtitle !== undefined ? (
          <Text variant="meta" tone="secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={styles.check}>{selected ? <Icon name="check" size="md" /> : null}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: layout.choiceRowHeight,
    gap: layout.gap,
    paddingVertical: spacing.sm,
  },
  text: { flex: 1, gap: spacing.xxs },
  titleLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { flexShrink: 1 },
  check: { width: icon.size.md, height: icon.size.md },
});
