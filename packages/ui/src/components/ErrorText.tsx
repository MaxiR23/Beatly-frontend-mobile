// INFO: a form or screen error line in today's style (meta, error tone), with an optional alert glyph before it, announced: an alert with a polite live region on Android, useAnnounce on iOS; a new attempt with the same message is announced again.
import { StyleSheet, View } from "react-native";

import { spacing } from "../tokens/spacing.ts";
import { Icon } from "./Icon.tsx";
import { Text } from "./Text.tsx";
import { useAnnounce } from "./useAnnounce.ts";

interface ErrorTextProps {
  message: string;
  // Changes once per submit (a mutation's submittedAt), so the same message is announced again on a new attempt.
  attempt?: number | undefined;
  testID?: string | undefined;
  // An alert glyph in the error tone before the message.
  icon?: boolean | undefined;
}

export function ErrorText({ message, attempt, testID, icon = false }: ErrorTextProps) {
  useAnnounce(message, attempt);
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      testID={testID}
      style={icon ? styles.row : undefined}
    >
      {icon ? <Icon name="alert" size="sm" tone="error" /> : null}
      {icon ? (
        <View style={styles.message}>
          <Text variant="meta" tone="error">
            {message}
          </Text>
        </View>
      ) : (
        <Text variant="meta" tone="error">
          {message}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  message: { flex: 1 },
});
