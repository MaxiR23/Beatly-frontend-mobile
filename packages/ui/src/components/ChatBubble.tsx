// INFO: a chat bubble: the user's on the accent fill, aligned to the end, or the AI's on the control surface, aligned to the start; each with its inner corner at the sender's side squared to radius.xs and at most its share of the list's width; the caller passes the text as a Text of the matching tone.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { color } from "../tokens/color.ts";
import { radius } from "../tokens/radius.ts";
import { layout, spacing } from "../tokens/spacing.ts";

interface ChatBubbleProps {
  role: "user" | "ai";
  children: ReactNode;
  testID?: string;
}

export function ChatBubble({ role, children, testID }: ChatBubbleProps) {
  return (
    <View style={[styles.bubble, role === "user" ? styles.user : styles.ai]} testID={testID}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
  },
  user: {
    alignSelf: "flex-end",
    maxWidth: `${String(layout.bubbleShare.user * 100)}%`,
    backgroundColor: color.accent.primary,
    borderBottomRightRadius: radius.xs,
  },
  ai: {
    alignSelf: "flex-start",
    maxWidth: `${String(layout.bubbleShare.ai * 100)}%`,
    backgroundColor: color.surface.control,
    borderBottomLeftRadius: radius.xs,
  },
});
