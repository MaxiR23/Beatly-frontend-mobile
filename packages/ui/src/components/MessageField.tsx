// INFO: the chat's message field: a pill entry on the control surface with its label hidden (read by assistive technology only) and a round send button after it; the button is off while the trimmed text is empty or the field is disabled, and the keyboard's send key sends too (never an empty or disabled one); the text is capped at maxLength. The caller passes every label translated and keeps the text.
import { StyleSheet, TextInput, View } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { maxFontScale, typography } from "../tokens/typography.ts";
import { IconButton } from "./IconButton.tsx";

interface MessageFieldProps {
  label: string;
  sendLabel: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  maxLength: number;
  // The entry and the button take no input (an answer is on its way).
  disabled?: boolean;
}

export function MessageField({
  label,
  sendLabel,
  placeholder,
  value,
  onChangeText,
  onSend,
  maxLength,
  disabled = false,
}: MessageFieldProps) {
  const empty = value.trim().length === 0;
  const send = () => {
    if (!empty && !disabled) onSend();
  };
  return (
    <View style={styles.row}>
      <TextInput
        accessibilityLabel={label}
        style={[styles.field, typography.body]}
        maxFontSizeMultiplier={maxFontScale}
        placeholderTextColor={color.text.tertiary}
        selectionColor={color.accent.primary}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        maxLength={maxLength}
        editable={!disabled}
        returnKeyType="send"
        onSubmitEditing={send}
        submitBehavior="submit"
        testID="message-field"
      />
      <IconButton
        icon="arrowUp"
        iconSize="md"
        variant="primaryCompact"
        accessibilityLabel={sendLabel}
        disabled={empty || disabled}
        onPress={send}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  field: {
    flex: 1,
    minWidth: 0,
    height: layout.controlHeight,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.full,
    borderWidth: border.width,
    borderColor: color.surface.border,
    backgroundColor: color.surface.control,
    color: color.text.primary,
  },
});
