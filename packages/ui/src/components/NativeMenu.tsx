// INFO: drawn through the swiftUI loader: the iOS system menu opened by a three-dots button in a fixed layout.controlHeight square with the ellipsis centered and the whole square as the trigger (the label carries the same frame and a rectangle content shape, since only the glyph is hit-tested otherwise), one button per item (narrow makes the trigger layout.iconButtonNarrow wide, as IconButton narrow). It is drawn only where isNativeMenuAvailable() is true (iOS with the ExpoUI module built in); everywhere else the caller draws its own sheet. The library is loaded lazily, once the native module is known to exist.
import type { ComponentProps } from "react";

import { color } from "../tokens/color.ts";
import { icon } from "../tokens/icon.ts";
import { layout } from "../tokens/spacing.ts";
import type { IconName } from "./Icon.tsx";
import { isSwiftUIAvailable, loadSwiftUI, type SwiftUIViews } from "./swiftUI.ts";

type SFSymbol = NonNullable<ComponentProps<SwiftUIViews["Button"]>["systemImage"]>;

export interface NativeMenuItem {
  key: string;
  label: string;
  icon: IconName;
  destructive?: boolean;
  onSelect: () => void;
}

interface NativeMenuProps {
  accessibilityLabel: string;
  items: readonly NativeMenuItem[];
  // A layout.iconButtonNarrow wide trigger (the height stays layout.controlHeight), as IconButton narrow.
  narrow?: boolean;
  testID?: string;
}

// The second SF Symbols exception after the native tab bar (ADR 023): the system menu draws SF Symbols, not our Icon.
const sfSymbol: Partial<Record<IconName, SFSymbol>> = {
  heart: "heart",
  plus: "plus",
  user: "person",
  music: "music.note",
  info: "info.circle",
  flag: "flag",
  x: "minus.circle",
  sparkles: "sparkles",
  pin: "pin",
  pencil: "pencil",
  trash: "trash",
};

export function isNativeMenuAvailable(): boolean {
  return isSwiftUIAvailable();
}

export function NativeMenu({ accessibilityLabel, items, narrow = false, testID }: NativeMenuProps) {
  const width = narrow ? layout.iconButtonNarrow : layout.controlHeight;
  const { views, modifiers } = loadSwiftUI();
  const { Host, Menu, Button, Image } = views;
  const { accessibilityLabel: labelModifier, frame, contentShape, shapes } = modifiers;
  return (
    <Host
      // A fixed control-height square: matchContents would shrink the host to the ellipsis, and SDK 58 hosts align their content top-leading by default.
      alignment="center"
      // The Host tints its content with the system accent otherwise; same color as the rest of the icons.
      seedColor={color.text.primary}
      style={{ width, height: layout.controlHeight }}
      {...(testID !== undefined ? { testID } : {})}
    >
      <Menu
        modifiers={[labelModifier(accessibilityLabel)]}
        label={
          <Image
            systemName="ellipsis"
            size={icon.size.lg}
            // Only the glyph is hit-tested otherwise: the frame and the rectangle make the whole control-height square open the menu.
            modifiers={[
              frame({ width, height: layout.controlHeight }),
              contentShape(shapes.rectangle()),
            ]}
          />
        }
      >
        {items.map((item) => {
          const systemImage = sfSymbol[item.icon];
          return (
            <Button
              key={item.key}
              label={item.label}
              {...(systemImage !== undefined ? { systemImage } : {})}
              role={item.destructive === true ? "destructive" : "default"}
              onPress={item.onSelect}
            />
          );
        })}
      </Menu>
    </Host>
  );
}
