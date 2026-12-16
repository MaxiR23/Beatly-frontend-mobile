// INFO: the text style of a text field's entry (Input, MessageField, SearchBar): typography.field's size and weight; single-line on iOS without its line height (React Native shifts single-line text with one; UITextField centers it itself), single-line on Android with includeFontPadding false and textAlignVertical center, multiline with typography.field whole on both.
import { StyleSheet, type TextStyle } from "react-native";

import { typography } from "../tokens/typography.ts";
import { isAndroidVariant } from "./platform.ts";

// Called in the component's body, never at module level: the platform is read on every call.
export function fieldText(multiline = false): TextStyle {
  if (multiline) return styles.multiline;
  return isAndroidVariant() ? styles.singleLineAndroid : styles.singleLineIos;
}

const styles = StyleSheet.create({
  multiline: { ...typography.field },
  singleLineIos: {
    fontSize: typography.field.fontSize,
    fontWeight: typography.field.fontWeight,
  },
  singleLineAndroid: {
    ...typography.field,
    includeFontPadding: false,
    textAlignVertical: "center",
  },
});
