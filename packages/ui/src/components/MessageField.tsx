// INFO: the chat's message field: a pill (the box: layout.fieldHeight, radius.full, border.width, color.surface.control) holding the entry (fieldText: typography.field's size, no line height on iOS, its label hidden, read by assistive technology only; the side padding is the entry's, so a tap anywhere in the pill focuses it) and a round send button of the same height after it, and an optional ai tone for the focus border (the box's); the button is off while the trimmed text is empty or the field is disabled, and the keyboard's send key sends too (never an empty or disabled one); the text is capped at maxLength. A send plays the sent text leaving (the entry fades out and rises motion.aiChat.textOut points over motion.duration.fast on motion.easing.exit, only the fade under reduce motion) and Despega on the button at once, and calls onSend when that ends (never when the field turned disabled meanwhile, then the text comes back); a second send meanwhile is ignored. The entry comes back at rest in the render after onSend, with the caller's new value, or with the same text when onSend did not change it (the caller clears the value inside onSend, synchronously: one that clears it after an await would see the sent text come back for that gap). The caller passes every label translated and keeps the text.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, TextInput, View } from "react-native";

import { border } from "../tokens/border.ts";
import { color } from "../tokens/color.ts";
import { motion } from "../tokens/motion.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";
import { maxFontScale } from "../tokens/typography.ts";
import { fieldText } from "./fieldText.ts";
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
  reduceMotion: boolean;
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
  reduceMotion,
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
  const [out] = useState(() => new Animated.Value(0));
  const [launch, setLaunch] = useState(0);
  // True from an accepted send until the render after onSend (or the send was dropped): a second send in that time is ignored.
  const leaving = useRef(false);
  // Whether onSend was already called for the send in flight; handledAt counts those calls so the render after onSend is a commit of its own.
  const sent = useRef<{ handled: boolean } | null>(null);
  const [handledAt, setHandledAt] = useState(0);
  const run = useRef<Animated.CompositeAnimation | null>(null);
  const mounted = useRef(true);
  const latest = useRef({ disabled, onSend });
  useEffect(() => {
    latest.current = { disabled, onSend };
  });
  const rest = () => {
    out.setValue(0);
    leaving.current = false;
    sent.current = null;
  };
  const send = () => {
    if (empty || disabled || leaving.current) return;
    leaving.current = true;
    sent.current = { handled: false };
    setLaunch((count) => count + 1);
    const next = Animated.timing(out, {
      toValue: 1,
      duration: motion.duration.fast,
      easing: Easing.bezier(...motion.easing.exit),
      useNativeDriver: true,
    });
    run.current = next;
    next.start(({ finished }) => {
      if (!finished || !mounted.current) return;
      if (latest.current.disabled) {
        rest();
        return;
      }
      if (sent.current !== null) sent.current.handled = true;
      // Batched with the caller's synchronous change of the value: both land in one render.
      setHandledAt((count) => count + 1);
      latest.current.onSend();
    });
  };
  // The entry comes back in the first render after onSend, before it is drawn: with the caller's new value, or the same text when onSend left it.
  useLayoutEffect(() => {
    if (sent.current?.handled === true) rest();
  }, [handledAt]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      run.current?.stop();
    };
  }, []);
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
    style: [
      styles.entry,
      fieldText(),
      {
        opacity: out.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        transform: reduceMotion
          ? []
          : [
              {
                translateY: out.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, -motion.aiChat.textOut],
                }),
              },
            ],
      },
    ],
  } as const;
  return (
    <View style={styles.row}>
      <Animated.View
        testID="message-field-box"
        style={[
          styles.box,
          {
            height,
            borderColor:
              tone === "ai"
                ? focus.interpolate({
                    inputRange: [0, 1],
                    outputRange: [color.surface.border, color.ai.focus],
                  })
                : color.surface.border,
          },
        ]}
      >
        <AnimatedTextInput
          {...entry}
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
        />
      </Animated.View>
      <IconButton
        icon="arrowUp"
        iconSize="md"
        variant="primaryCompact"
        field
        accessibilityLabel={sendLabel}
        disabled={empty || disabled}
        onPress={send}
        launch={launch}
        reduceMotion={reduceMotion}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  box: {
    flex: 1,
    minWidth: 0,
    borderRadius: radius.full,
    borderWidth: border.width,
    backgroundColor: color.surface.control,
  },
  entry: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    color: color.text.primary,
  },
});
