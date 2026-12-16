// INFO: labeled text input on the card surface, the text field's height (layout.fieldHeight on iOS, layout.fieldHeightAndroid on Android) and text (fieldText: typography.field's size, no line height on single-line iOS), with an optional
// error, an optional multiline mode at text area height, and an optional eye
// button that shows and hides a secure entry, an optional fixed prefix
// drawn before the entry, outside its value, and optional autoCorrect and
// textContentType passed to the entry, an optional maxLength that stops the entry at that many characters, an optional disabled state, an optional autoFocus, an optional tone ai (the focus border in color.ai.focus; iOS animates it over motion.duration.fast on the JS driver) and an optional alert glyph before the error. On Android it is the Material 3
// outlined text field (ADR 027): an outline with extra-small corners, the label
// inside at rest rising onto the outline on focus or with text (without an
// animation under reduce motion), a thicker accent outline on focus (color.ai.focus with tone ai), the error
// color on error, the error under the field announced. The label's notch
// assumes the field sits on color.surface.raised. On iOS the error is announced
// (ErrorText) when it appears, changes or repeats on a new attempt, and it is
// the field's accessibilityHint, so focus reads the label and then the error.
import { useLayoutEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, TextInput, View } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { maxFontScale, typography } from "../tokens/typography.ts";
import { ErrorText } from "./ErrorText.tsx";
import { Icon } from "./Icon.tsx";
import { fieldText } from "./fieldText.ts";
import { isAndroidVariant } from "./platform.ts";
import { Text } from "./Text.tsx";

interface InputProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  error?: string;
  // The attempt the error belongs to (a mutation's submittedAt), so the same error is announced again on a new submit.
  errorAttempt?: number | undefined;
  secureTextEntry?: boolean;
  multiline?: boolean;
  maxLength?: number;
  reveal?: { show: string; hide: string };
  keyboardType?: "default" | "email-address";
  autoCapitalize?: "none" | "sentences" | "words";
  autoComplete?: "email" | "password" | "new-password" | "name" | "off";
  autoCorrect?: boolean;
  // The entry cannot be edited.
  disabled?: boolean;
  // An alert glyph before the error message.
  errorIcon?: boolean;
  textContentType?: "none";
  prefix?: string;
  // The focus look: "ai" turns the border (the outline on Android) to color.ai.focus on focus; iOS animates it over motion.duration.fast, as MessageField does.
  tone?: "ai";
  // Takes the focus when it mounts.
  autoFocus?: boolean;
  // On Android: the label moves without an animation; iOS ignores it.
  reduceMotion: boolean;
}

// Every prop of the Input, passed explicitly (undefined when absent), plus the shared reveal state.
type AndroidInputProps = { [K in keyof Required<InputProps>]: InputProps[K] | undefined } & {
  revealed: boolean;
  onToggleReveal: () => void;
  secure: boolean | undefined;
};

export function Input({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  errorAttempt,
  secureTextEntry,
  multiline,
  maxLength,
  reveal,
  keyboardType,
  autoCapitalize,
  autoComplete,
  autoCorrect,
  textContentType,
  disabled,
  errorIcon,
  prefix,
  tone,
  autoFocus,
  reduceMotion,
}: InputProps) {
  const [revealed, setRevealed] = useState(false);
  const secure = reveal === undefined ? secureTextEntry : !revealed;
  const [focus] = useState(() => new Animated.Value(0));
  // The run in flight; read and written in the focus handlers only.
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

  if (isAndroidVariant()) {
    return (
      <AndroidInput
        label={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        error={error}
        errorAttempt={errorAttempt}
        secureTextEntry={secureTextEntry}
        multiline={multiline}
        maxLength={maxLength}
        reveal={reveal}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        autoCorrect={autoCorrect}
        textContentType={textContentType}
        disabled={disabled}
        errorIcon={errorIcon}
        prefix={prefix}
        tone={tone}
        autoFocus={autoFocus}
        reduceMotion={reduceMotion}
        secure={secure}
        revealed={revealed}
        onToggleReveal={() => {
          setRevealed(!revealed);
        }}
      />
    );
  }

  return (
    <View style={styles.column}>
      <Text variant="label" tone="secondary">
        {label}
      </Text>
      <Animated.View
        style={[
          styles.field,
          multiline ? styles.fieldMultiline : undefined,
          {
            borderColor: error
              ? color.status.error
              : tone === "ai"
                ? focus.interpolate({
                    inputRange: [0, 1],
                    outputRange: [color.surface.border, color.ai.focus],
                  })
                : color.surface.border,
          },
        ]}
      >
        {prefix !== undefined ? (
          <View accessible={false} style={styles.prefix}>
            <Text variant="field" tone="secondary">
              {prefix}
            </Text>
          </View>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={error === "" ? undefined : error}
          maxFontSizeMultiplier={maxFontScale}
          placeholderTextColor={color.text.tertiary}
          selectionColor={color.accent.primary}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          secureTextEntry={secure}
          multiline={multiline}
          maxLength={maxLength}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          autoCorrect={autoCorrect}
          textContentType={textContentType}
          editable={disabled === true ? false : undefined}
          autoFocus={autoFocus}
          {...(tone === "ai"
            ? {
                onFocus: () => {
                  moveFocus(1);
                },
                onBlur: () => {
                  moveFocus(0);
                },
              }
            : {})}
          style={[
            styles.input,
            fieldText(multiline === true),
            multiline ? styles.inputMultiline : styles.inputIos,
            prefix !== undefined ? styles.inputAfterPrefix : undefined,
          ]}
        />
        {reveal ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? reveal.hide : reveal.show}
            hitSlop={{ top: border.width, bottom: border.width }}
            onPress={() => {
              setRevealed(!revealed);
            }}
            style={styles.reveal}
          >
            <Icon name={revealed ? "eyeOff" : "eye"} size="md" tone="tertiary" />
          </Pressable>
        ) : null}
      </Animated.View>
      {error ? <ErrorText message={error} attempt={errorAttempt} icon={errorIcon} /> : null}
    </View>
  );
}

const raisedScale = typography.meta.fontSize / typography.field.fontSize;

function AndroidInput({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  errorAttempt,
  multiline,
  maxLength,
  reveal,
  keyboardType,
  autoCapitalize,
  autoComplete,
  autoCorrect,
  textContentType,
  disabled,
  errorIcon,
  prefix,
  tone,
  autoFocus,
  reduceMotion,
  secure,
  revealed,
  onToggleReveal,
}: AndroidInputProps) {
  const [focused, setFocused] = useState(false);
  const raised = focused || value !== "";
  const [progress] = useState(() => new Animated.Value(raised ? 1 : 0));
  const placed = useRef(false);

  useLayoutEffect(() => {
    if (!placed.current || reduceMotion) {
      progress.setValue(raised ? 1 : 0);
      placed.current = true;
      return;
    }
    const move = Animated.timing(progress, {
      toValue: raised ? 1 : 0,
      duration: motion.duration.fast,
      useNativeDriver: true,
    });
    move.start();
    return () => {
      move.stop();
    };
  }, [progress, raised, reduceMotion]);

  const restTop = multiline
    ? spacing.md
    : (layout.fieldHeightAndroid - typography.field.lineHeight) / 2;
  const raisedShift = -(restTop + typography.field.lineHeight / 2);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [0, raisedShift] });
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, raisedScale] });
  const showPrefix = prefix !== undefined && raised;

  return (
    <View style={styles.androidColumn}>
      <View style={[styles.androidField, multiline ? styles.fieldMultiline : undefined]}>
        <View
          pointerEvents="none"
          testID="input-outline"
          style={[
            styles.androidOutline,
            {
              borderWidth: focused ? border.widthFocused : border.width,
              borderColor: error
                ? color.status.error
                : focused
                  ? tone === "ai"
                    ? color.ai.focus
                    : color.accent.primary
                  : color.surface.border,
            },
          ]}
        />
        {showPrefix ? (
          <View accessible={false} style={styles.prefix}>
            <Text variant="field" tone="secondary">
              {prefix}
            </Text>
          </View>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          maxFontSizeMultiplier={maxFontScale}
          placeholderTextColor={color.text.tertiary}
          selectionColor={color.accent.primary}
          value={value}
          onChangeText={onChangeText}
          placeholder={raised ? placeholder : undefined}
          secureTextEntry={secure}
          multiline={multiline}
          maxLength={maxLength}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          autoCorrect={autoCorrect}
          textContentType={textContentType}
          editable={disabled === true ? false : undefined}
          autoFocus={autoFocus}
          onFocus={() => {
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          style={[
            styles.input,
            fieldText(multiline === true),
            styles.inputAndroid,
            multiline ? styles.inputMultiline : undefined,
            showPrefix ? styles.inputAfterPrefix : undefined,
          ]}
        />
        {reveal ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? reveal.hide : reveal.show}
            hitSlop={{ top: border.width, bottom: border.width }}
            onPress={onToggleReveal}
            style={styles.reveal}
          >
            <Icon name={revealed ? "eyeOff" : "eye"} size="md" tone="tertiary" />
          </Pressable>
        ) : null}
        <Animated.View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          testID="input-label"
          style={[styles.androidLabel, { top: restTop, transform: [{ translateY }, { scale }] }]}
        >
          <Text
            variant="field"
            tone={error ? "error" : focused ? "primary" : "secondary"}
            numberOfLines={1}
          >
            {label}
          </Text>
        </Animated.View>
      </View>
      {error ? (
        <View style={styles.androidSupporting} testID="input-error">
          <ErrorText
            message={error}
            attempt={errorAttempt}
            testID="input-error-message"
            icon={errorIcon}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: spacing.xs },
  field: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: layout.fieldHeight,
    backgroundColor: color.surface.card,
    borderWidth: border.width,
    borderRadius: radius.md,
  },
  fieldMultiline: { alignItems: "stretch", minHeight: layout.textAreaHeight },
  input: {
    flex: 1,
    color: color.text.primary,
    paddingHorizontal: spacing.lg,
  },
  // The single-line entry fills the box's inner height with no vertical padding; the platform centers its text.
  inputIos: { alignSelf: "stretch", paddingVertical: spacing.none },
  inputAndroid: { paddingVertical: spacing.md },
  prefix: { paddingLeft: spacing.lg },
  inputAfterPrefix: { paddingLeft: spacing.xs },
  inputMultiline: { textAlignVertical: "top", paddingVertical: spacing.md },
  reveal: {
    alignSelf: "stretch",
    width: layout.controlHeight,
    alignItems: "center",
    justifyContent: "center",
  },
  androidColumn: { gap: spacing.xs },
  androidField: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: layout.fieldHeightAndroid,
  },
  androidOutline: { ...StyleSheet.absoluteFill, borderRadius: radius.xs },
  androidLabel: {
    position: "absolute",
    left: spacing.lg - spacing.xs,
    paddingHorizontal: spacing.xs,
    backgroundColor: color.surface.raised,
    transformOrigin: "left center",
  },
  androidSupporting: { paddingHorizontal: spacing.lg },
});
