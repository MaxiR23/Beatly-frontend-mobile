// INFO: the header of a tab screen: an optional title at the start and the caller's buttons at the end, spacing.xs apart, in a row always layout.controlHeight tall, so the buttons stay at the same place in every tab. On iOS the row takes back the part of the top safe area under layout.statusBarContent, up to layout.statusBarLiftMax, and then leaves spacing.xs under itself.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { layout, spacing } from "../tokens/spacing.ts";
import { isAndroidVariant } from "./platform.ts";
import { Text } from "./Text.tsx";

interface TabHeaderProps {
  // The window's top safe-area inset, read by the screen.
  topInset: number;
  title?: string;
  children: ReactNode;
}

export function TabHeader({ topInset, title, children }: TabHeaderProps) {
  // Android never lifts: its status bar uses the whole inset.
  const lift = isAndroidVariant()
    ? 0
    : Math.min(Math.max(0, topInset - layout.statusBarContent), layout.statusBarLiftMax);
  return (
    <View
      testID="tab-header"
      style={[styles.header, lift > 0 ? [styles.lifted, { marginTop: -lift }] : null]}
    >
      {title !== undefined ? <Text variant="title">{title}</Text> : null}
      <View testID="tab-header-end" style={styles.end}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    // Fixed, with no vertical padding: the content never changes it.
    height: layout.controlHeight,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: layout.gutter,
  },
  lifted: { marginBottom: spacing.xs },
  // The auto margin keeps the buttons at the end with no title too.
  end: { flexDirection: "row", alignItems: "center", gap: spacing.xs, marginLeft: "auto" },
});
