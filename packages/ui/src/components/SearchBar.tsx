// INFO: a pill search field on the card surface, the text field's height (layout.fieldHeight on iOS, layout.fieldHeightAndroid on Android) and text (fieldText: typography.field's size, no line height on iOS), with a leading search icon and a clear button while it has text.
import { StyleSheet, TextInput, View } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { maxFontScale } from "../tokens/typography.ts";
import { Icon } from "./Icon.tsx";
import { fieldText } from "./fieldText.ts";
import { IconButton } from "./IconButton.tsx";
import { isAndroidVariant } from "./platform.ts";

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  accessibilityLabel: string;
  clearLabel: string;
  onSubmit: () => void;
}

export function SearchBar({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  clearLabel,
  onSubmit,
}: SearchBarProps) {
  return (
    <View
      style={[
        styles.field,
        { height: isAndroidVariant() ? layout.fieldHeightAndroid : layout.fieldHeight },
      ]}
    >
      <Icon name="search" size="md" tone="tertiary" />
      <TextInput
        accessibilityLabel={accessibilityLabel}
        maxFontSizeMultiplier={maxFontScale}
        placeholderTextColor={color.text.tertiary}
        selectionColor={color.accent.primary}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={onSubmit}
        style={[styles.input, fieldText()]}
      />
      {value !== "" ? (
        <IconButton
          icon="x"
          accessibilityLabel={clearLabel}
          field
          onPress={() => {
            onChangeText("");
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: color.surface.card,
    borderWidth: border.width,
    borderColor: color.surface.border,
    borderRadius: radius.full,
    paddingLeft: spacing.lg,
    gap: spacing.sm,
  },
  input: {
    flex: 1,
    color: color.text.primary,
  },
});
