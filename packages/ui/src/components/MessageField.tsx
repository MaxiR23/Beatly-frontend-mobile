// INFO: the chat's message field: a pill entry on the control surface (the text field's height and text) with its label hidden (read by assistive technology only) and a round send button of the same height after it, and an optional ai tone for the focus border; the button is off while the trimmed text is empty or the field is disabled, and the keyboard's send key sends too (never an empty or disabled one); the text is capped at maxLength. The caller passes every label translated and keeps the text.
import { useRef, useState } from "react";
import { Animated, StyleSheet, TextInput, View } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { maxFontScale, typography } from "../tokens/typography.ts";
import { IconButton } from "./IconButton.tsx";
import { isAndroidVariant } from "./platform.ts";

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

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
  // The focus look: "ai" turns the border to color.ai.focus on focus over motion.duration.fast and back on blur; without it the focus look is the platform's.
  tone?: "ai";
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
  tone,
}: MessageFieldProps) {
  const [focus] = useState(() => new Animated.Value(0));
  // The run in flight; read and written in the focus handlers only, so a focus change never re-renders the field.
  const running = useRef<Animated.CompositeAnimation | null>(null);
  const moveFocus = (toValue: 0 | 1) => {
    running.current?.stop();
    const next = Animated.timing(focus, {
      toValue,
      duration: motion.duration.fast,
      useNativeDriver: false,
    });
    running.current = next;
    next.start();
  };
  const height = isAndroidVariant() ? layout.fieldHeightAndroid : layout.fieldHeight;
  const empty = value.trim().length === 0;
  const send = () => {
    if (!empty && !disabled) onSend();
  };
  const entry = {
    accessibilityLabel: label,
    maxFontSizeMultiplier: maxFontScale,
    placeholderTextColor: color.text.tertiary,
    selectionColor: color.accent.primary,
    value,
    onChangeText,
    placeholder,
    maxLength,
    editable: !disabled,
    returnKeyType: "send",
    onSubmitEditing: send,
    submitBehavior: "submit",
    testID: "message-field",
  } as const;
  return (
    <View style={styles.row}>
      {tone === "ai" ? (
        <AnimatedTextInput
          {...entry}
          style={[
            styles.field,
            typography.field,
            {
              height,
              borderColor: focus.interpolate({
                inputRange: [0, 1],
                outputRange: [color.surface.border, color.ai.focus],
              }),
            },
          ]}
          onFocus={() => {
            moveFocus(1);
          }}
          onBlur={() => {
            moveFocus(0);
          }}
        />
      ) : (
        <TextInput {...entry} style={[styles.field, typography.field, { height }]} />
      )}
      <IconButton
        icon="arrowUp"
        iconSize="md"
        variant="primaryCompact"
        field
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
    paddingHorizontal: spacing.lg,
    borderRadius: radius.full,
    borderWidth: border.width,
    borderColor: color.surface.border,
    backgroundColor: color.surface.control,
    color: color.text.primary,
  },
});
