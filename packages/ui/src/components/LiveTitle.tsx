// INFO: a header title (typography.subtitle, centered, one line) announced when its text changes: useAnnounce on iOS, a polite live region on Android. The one title that announces itself, for a count that changes (the selection of the AI history).
import { View } from "react-native";

import { Text } from "./Text.tsx";
import { useAnnounce } from "./useAnnounce.ts";

interface LiveTitleProps {
  text: string;
  testID?: string;
}

export function LiveTitle({ text, testID = "live-title" }: LiveTitleProps) {
  useAnnounce(text);
  return (
    <View accessibilityLiveRegion="polite" testID={testID}>
      <Text variant="subtitle" align="center" numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}
