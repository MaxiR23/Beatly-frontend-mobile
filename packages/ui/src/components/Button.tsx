// INFO: pill or field-shaped button with primary, secondary, ghost, destructive (error text and border) and destructiveFill (a color.status.error fill with the inverse label, for an irreversible action) variants, a loading
// state that swaps the label for a spinner (or, with a loadingLabel, shows the spinner beside it), a disabled state, an optional glyph before the label, and an optional fill that takes its share of a row at the control height.
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { Text } from "./Text.tsx";
import { toneColor, type Tone } from "./tone.ts";
import { pressFeedback } from "./pressFeedback.ts";

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost" | "destructive" | "destructiveFill";
  shape?: "pill" | "field";
  loading?: boolean;
  // Drawn next to the spinner while loading, and the accessible name then.
  loadingLabel?: string;
  disabled?: boolean;
  // A glyph before the label.
  icon?: IconName;
  // Fills its share of a row (flex 1) at the control height.
  fill?: boolean;
}

export function Button({
  label,
  onPress,
  variant = "primary",
  shape = "pill",
  loading = false,
  loadingLabel,
  disabled = false,
  icon,
  fill = false,
}: ButtonProps) {
  const inactive = disabled || loading;
  const labelTone: Tone = disabled
    ? "disabled"
    : variant === "primary" || variant === "destructiveFill"
      ? "inverse"
      : variant === "destructive"
        ? "error"
        : "primary";

  const press = pressFeedback({
    on: variant === "primary" || variant === "destructiveFill" ? "accent" : "surface",
  });
  return (
    <Pressable
      android_ripple={press.android_ripple}
      accessibilityRole="button"
      accessibilityLabel={loading && loadingLabel !== undefined ? loadingLabel : label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        shape === "field" && styles.field,
        fill && styles.fill,
        styles[variant],
        disabled && styles.disabled,
        press.style(pressed),
      ]}
    >
      {loading && loadingLabel !== undefined ? (
        <View style={styles.content}>
          <ActivityIndicator size="small" color={toneColor[labelTone]} />
          <Text variant="button" tone={labelTone}>
            {loadingLabel}
          </Text>
        </View>
      ) : loading ? (
        <ActivityIndicator size="small" color={toneColor[labelTone]} />
      ) : icon === undefined ? (
        <Text variant="button" tone={labelTone}>
          {label}
        </Text>
      ) : (
        <View style={styles.content}>
          <Icon name={icon} size="lg" tone={labelTone} />
          <Text variant="button" tone={labelTone}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  field: { borderRadius: radius.md, minHeight: layout.controlHeight },
  fill: { flex: 1, height: layout.controlHeight },
  content: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  primary: { backgroundColor: color.accent.primary },
  secondary: { backgroundColor: color.surface.control },
  destructive: {
    backgroundColor: color.surface.control,
    borderWidth: border.width,
    borderColor: color.status.error,
  },
  destructiveFill: { backgroundColor: color.status.error },
  ghost: { backgroundColor: color.overlay.subtle },
  disabled: { backgroundColor: color.surface.control },
});
