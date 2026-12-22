// packages/ui/test/press-feedback-usage.test.tsx
//
// Cross-cutting test: the 18 pressable components take their press feedback from pressFeedback.
//
// Tested:
// - ActionRow, AiPlaylistCard, Avatar, AvatarRow, Button, Chip, FloatingTabBar, GenreRow, IconButton, MediaCard, MediaRow, MiniPlayer, Notice, PlayButton, RecentRow, SegmentedControl, SwitchRow, TrackRow
//
// What is covered:
// - iOS: no ripple prop on the pressable, no opacity while unpressed, motion.pressOpacity while pressed
// - Both platforms: the content pressables (the MediaRow and TrackRow bodies, MediaCard, the AiPlaylistCard summary) have no ripple and no clip and fade to motion.pressOpacitySoft (ADR 044)
// - Android: a foreground ripple in the expected token color, no background ripple, the clip (overflow hidden, radius.full for the round ones), no opacity
// - Android: a MediaRow with press="control" (with and without trailing), the mini player's play and next, the SegmentedControl tabs, and the tab bar's tabs fade instead of rippling (DESIGN.md, Motion); the MiniPlayer body has no end padding of its own
//
// Run with: pnpm --filter @beatly/ui test -- press-feedback-usage
//
// SEE: packages/ui/src/components/pressFeedback.ts

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Animated, Platform, processColor, type StyleProp, type ViewStyle } from "react-native";
import type { ReactElement } from "react";

import { ActionRow } from "../src/components/ActionRow.tsx";
import { AiPlaylistCard } from "../src/components/AiPlaylistCard.tsx";
import { Avatar } from "../src/components/Avatar.tsx";
import { AvatarRow } from "../src/components/AvatarRow.tsx";
import { Button } from "../src/components/Button.tsx";
import { Chip } from "../src/components/Chip.tsx";
import { FloatingTabBar } from "../src/components/FloatingTabBar.tsx";
import { GenreRow } from "../src/components/GenreRow.tsx";
import { IconButton } from "../src/components/IconButton.tsx";
import { MediaCard } from "../src/components/MediaCard.tsx";
import { MediaRow } from "../src/components/MediaRow.tsx";
import { MiniPlayer } from "../src/components/MiniPlayer.tsx";
import { Notice } from "../src/components/Notice.tsx";
import { PlayButton } from "../src/components/PlayButton.tsx";
import { RecentRow } from "../src/components/RecentRow.tsx";
import { SegmentedControl } from "../src/components/SegmentedControl.tsx";
import { SwitchRow } from "../src/components/SwitchRow.tsx";
import { TrackRow } from "../src/components/TrackRow.tsx";
import { motion } from "../src/tokens/motion.ts";
import { spacing } from "../src/tokens/spacing.ts";
import { color } from "../src/tokens/color.ts";
import { radius } from "../src/tokens/radius.ts";
import { flatStyle } from "./helpers/flatStyle.ts";

interface ReactNativeView {
  View: unknown;
}

jest.mock("expo-glass-effect", () => {
  const { View } = jest.requireActual<ReactNativeView>("react-native");
  return {
    GlassView: View,
    isLiquidGlassAvailable: () => false,
    isGlassEffectAPIAvailable: () => false,
  };
});

afterEach(() => {
  Platform.OS = "ios";
});

const noop = () => undefined;
const labels = { open: "Open", play: "Play", pause: "Pause", next: "Next" };

type PressableNode = ReturnType<typeof screen.getByTestId>;

interface Site {
  name: string;
  element: () => ReactElement;
  find: () => PressableNode;
  on: "surface" | "accent";
  shape: "rect" | "round" | "own";
  // The pressable exists on Android only.
  androidOnly?: true;
  // The pressable fades instead of rippling on Android (a documented departure, DESIGN.md, Motion).
  androidFade?: true;
  // A row or a card of content: the soft fade on both platforms.
  soft?: true;
}

const sites: readonly Site[] = [
  {
    name: "ActionRow",
    element: () => <ActionRow icon="plus" label="Add" onPress={noop} />,
    find: () => screen.getByRole("button", { name: "Add" }),
    on: "surface",
    shape: "rect",
  },
  {
    name: "AiPlaylistCard summary",
    element: () => (
      <AiPlaylistCard
        intro="Here"
        cover={null}
        title="Mix"
        meta="10 songs"
        playLabel="Play"
        onPlay={noop}
        onOpen={noop}
        saveLabel="Save"
        onSave={noop}
        saving={false}
        saved={false}
        savedLabel="Saved"
      />
    ),
    find: () => screen.getByTestId("ai-playlist-card-open"),
    on: "surface",
    shape: "rect",
    soft: true,
  },
  {
    name: "Avatar",
    element: () => <Avatar name="Ana" accessibilityLabel="Account" onPress={noop} />,
    find: () => screen.getByRole("button", { name: "Account" }),
    on: "surface",
    shape: "own",
  },
  {
    name: "AvatarRow",
    element: () => (
      <AvatarRow
        identity={{ name: "Ana", title: "Ana" }}
        subtitle="Profile"
        accessibilityLabel="Profile row"
        onPress={noop}
      />
    ),
    find: () => screen.getByRole("button", { name: "Profile row" }),
    on: "surface",
    shape: "rect",
  },
  {
    name: "Button primary",
    element: () => <Button label="Go" onPress={noop} />,
    find: () => screen.getByRole("button", { name: "Go" }),
    on: "accent",
    shape: "own",
  },
  {
    name: "Button secondary",
    element: () => <Button label="Go" variant="secondary" onPress={noop} />,
    find: () => screen.getByRole("button", { name: "Go" }),
    on: "surface",
    shape: "own",
  },
  {
    name: "Chip selected",
    element: () => <Chip label="Hits" selected onPress={noop} />,
    find: () => screen.getByRole("button", { name: "Hits" }),
    // On Android the selected chip sits on color.overlay.muted, not the accent (issue 118).
    on: "surface",
    shape: "own",
  },
  {
    name: "FloatingTabBar",
    element: () => (
      <FloatingTabBar
        bottomInset={0}
        tabs={[{ key: "a", icon: "house", label: "Home", selected: true, onPress: noop }]}
      />
    ),
    find: () => screen.getByRole("tab", { name: "Home" }),
    on: "surface",
    shape: "own",
    androidFade: true,
  },
  {
    name: "GenreRow",
    element: () => <GenreRow slug="rock" name="Rock" onPress={noop} />,
    find: () => screen.getByRole("button"),
    on: "surface",
    shape: "rect",
  },
  {
    name: "IconButton plain",
    element: () => <IconButton icon="plus" accessibilityLabel="Add" onPress={noop} />,
    find: () => screen.getByRole("button", { name: "Add" }),
    on: "surface",
    shape: "round",
  },
  {
    name: "IconButton primary",
    element: () => (
      <IconButton icon="plus" accessibilityLabel="Add" variant="primary" onPress={noop} />
    ),
    find: () => screen.getByRole("button", { name: "Add" }),
    on: "accent",
    shape: "round",
  },
  {
    name: "MediaCard",
    element: () => <MediaCard title="Card" images={[]} shape="square" onPress={noop} />,
    find: () => screen.getByRole("button"),
    on: "surface",
    shape: "rect",
    soft: true,
  },
  {
    name: "MediaRow",
    element: () => <MediaRow title="Row" images={[]} shape="square" onPress={noop} />,
    find: () => screen.getByRole("button", { name: "Row" }),
    on: "surface",
    shape: "rect",
    soft: true,
  },
  {
    name: "MediaRow with trailing",
    element: () => (
      <MediaRow title="Row" images={[]} shape="square" onPress={noop} trailing={null} />
    ),
    find: () => screen.getByRole("button", { name: "Row" }),
    on: "surface",
    shape: "rect",
    soft: true,
  },
  {
    name: "MediaRow control",
    element: () => (
      <MediaRow title="Row" images={[]} shape="square" press="control" onPress={noop} />
    ),
    find: () => screen.getByRole("button", { name: "Row" }),
    on: "surface",
    shape: "rect",
    androidFade: true,
  },
  {
    name: "MediaRow control with trailing",
    element: () => (
      <MediaRow
        title="Row"
        images={[]}
        shape="square"
        press="control"
        onPress={noop}
        trailing={null}
      />
    ),
    find: () => screen.getByRole("button", { name: "Row" }),
    on: "surface",
    shape: "rect",
    androidFade: true,
  },
  {
    name: "MiniPlayer",
    element: () => (
      <MiniPlayer
        title="Song"
        subtitle="Artist"
        image={null}
        tint={null}
        surface="bare"
        playing={false}
        reduceMotion
        busy={false}
        labels={labels}
        onOpen={noop}
        onToggle={noop}
        onNext={noop}
      />
    ),
    find: () => screen.getByRole("button", { name: "Open" }),
    on: "surface",
    shape: "rect",
  },
  {
    name: "MiniPlayer play",
    element: () => (
      <MiniPlayer
        title="Song"
        subtitle="Artist"
        image={null}
        tint={null}
        surface="bare"
        playing={false}
        reduceMotion
        busy={false}
        labels={labels}
        onOpen={noop}
        onToggle={noop}
        onNext={noop}
      />
    ),
    find: () => screen.getByRole("button", { name: "Play" }),
    on: "surface",
    shape: "round",
    androidFade: true,
  },
  {
    name: "MiniPlayer next",
    element: () => (
      <MiniPlayer
        title="Song"
        subtitle="Artist"
        image={null}
        tint={null}
        surface="bare"
        playing={false}
        reduceMotion
        busy={false}
        labels={labels}
        onOpen={noop}
        onToggle={noop}
        onNext={noop}
      />
    ),
    find: () => screen.getByRole("button", { name: "Next" }),
    on: "surface",
    shape: "round",
    androidFade: true,
  },
  {
    name: "PlayButton",
    element: () => (
      <PlayButton
        state="idle"
        playLabel="Play"
        pauseLabel="Pause"
        reduceMotion
        disabled={false}
        shrink={new Animated.Value(0)}
        onPress={noop}
        testID="play"
      />
    ),
    find: () => screen.getByTestId("play"),
    on: "accent",
    shape: "round",
  },
  {
    name: "RecentRow",
    element: () => <RecentRow label="query" onPress={noop} removeLabel="Remove" onRemove={noop} />,
    find: () => screen.getByRole("button", { name: "query" }),
    on: "surface",
    shape: "rect",
  },
  {
    name: "SegmentedControl",
    element: () => (
      <SegmentedControl
        options={[{ key: "a", label: "Alpha" }]}
        selected="a"
        onChange={noop}
        reduceMotion={false}
      />
    ),
    find: () => {
      const [first] = screen.getAllByRole("tab");
      if (first === undefined) throw new Error("no tab rendered");
      return first;
    },
    on: "surface",
    shape: "rect",
    androidFade: true,
  },
  {
    name: "TrackRow",
    element: () => <TrackRow number={1} title="Track" available onPress={noop} />,
    find: () => screen.getByRole("button", { name: "Track" }),
    on: "surface",
    shape: "rect",
    soft: true,
  },
  {
    name: "Notice action",
    element: () => (
      <Notice floating tone="error" message="Failed" action={{ label: "Undo", onPress: noop }} />
    ),
    find: () => screen.getByRole("button", { name: "Undo" }),
    on: "accent",
    shape: "round",
    androidOnly: true,
  },
  {
    name: "SwitchRow off",
    element: () => (
      <SwitchRow
        label="Public"
        helper="Anyone"
        value={false}
        onValueChange={noop}
        reduceMotion={false}
      />
    ),
    find: () => screen.getByRole("switch", { name: "Public" }),
    on: "surface",
    shape: "round",
    androidOnly: true,
  },
  {
    name: "SwitchRow on",
    element: () => (
      <SwitchRow label="Public" helper="Anyone" value onValueChange={noop} reduceMotion={false} />
    ),
    find: () => screen.getByRole("switch", { name: "Public" }),
    on: "accent",
    shape: "round",
    androidOnly: true,
  },
  {
    name: "TrackRow with trailing",
    element: () => <TrackRow number={1} title="Track" available onPress={noop} trailing={null} />,
    find: () => screen.getByRole("button", { name: "Track" }),
    on: "surface",
    shape: "rect",
    soft: true,
  },
];

const iosSites = sites.filter((s) => s.androidOnly !== true);
const softSites = sites.filter((s) => s.soft === true);

function flat(node: PressableNode): ViewStyle {
  // An unstyled pressable (PlayButton at rest) has no style: flatStyle gives {}.
  return Object.assign({}, flatStyle(node.props.style as StyleProp<ViewStyle>));
}

describe("press feedback usage", () => {
  it.each(iosSites)("$name has no ripple and does not fade at rest on iOS", async (site) => {
    Platform.OS = "ios";
    await render(site.element());
    const node = site.find();
    expect(node.props.nativeForegroundAndroid).toBeUndefined();
    expect(node.props.nativeBackgroundAndroid).toBeUndefined();
    expect(flat(node)).not.toHaveProperty("opacity");
  });

  it.each(iosSites.filter((s) => s.soft !== true))(
    "$name fades to motion.pressOpacity while pressed on iOS",
    async (site) => {
      Platform.OS = "ios";
      await render(site.element());
      await fireEvent(site.find(), "responderGrant", {
        nativeEvent: { touches: [], pageX: 0, pageY: 0, timestamp: 0 },
        persist: () => undefined,
        currentTarget: 1,
      });
      expect(flat(site.find()).opacity).toBe(motion.pressOpacity);
    },
  );

  describe.each(["ios", "android"] as const)("content on %s", (platform) => {
    it.each(softSites)(
      "$name has no ripple or clip and fades to motion.pressOpacitySoft",
      async (site) => {
        Platform.OS = platform;
        await render(site.element());
        const node = site.find();
        expect(node.props.nativeForegroundAndroid).toBeUndefined();
        expect(node.props.nativeBackgroundAndroid).toBeUndefined();
        expect(flat(node)).not.toHaveProperty("overflow");
        expect(flat(node)).not.toHaveProperty("opacity");
        await fireEvent(node, "responderGrant", {
          nativeEvent: { touches: [], pageX: 0, pageY: 0, timestamp: 0 },
          persist: () => undefined,
          currentTarget: 1,
        });
        expect(flat(site.find()).opacity).toBe(motion.pressOpacitySoft);
      },
    );
  });

  it("MiniPlayer's body has no end padding of its own on either platform", async () => {
    const site = sites.find((s) => s.name === "MiniPlayer");
    if (site === undefined) throw new Error("MiniPlayer site missing");
    Platform.OS = "android";
    const android = await render(site.element());
    expect(flat(site.find())).not.toHaveProperty("paddingRight");
    expect(flat(site.find()).paddingHorizontal).toBe(spacing.xs);
    await android.unmount();
    Platform.OS = "ios";
    await render(site.element());
    expect(flat(site.find())).not.toHaveProperty("paddingRight");
    expect(flat(site.find()).paddingHorizontal).toBe(spacing.xs);
  });

  it.each(sites.filter((s) => s.androidFade === true))(
    "$name fades instead of rippling on Android",
    async (site) => {
      Platform.OS = "android";
      await render(site.element());
      const node = site.find();
      expect(node.props.nativeForegroundAndroid).toBeUndefined();
      expect(node.props.nativeBackgroundAndroid).toBeUndefined();
      expect(flat(node)).not.toHaveProperty("overflow");
      expect(flat(node)).not.toHaveProperty("opacity");
      await fireEvent(node, "responderGrant", {
        nativeEvent: { touches: [], pageX: 0, pageY: 0, timestamp: 0 },
        persist: () => undefined,
        currentTarget: 1,
      });
      expect(flat(site.find()).opacity).toBe(motion.pressOpacity);
    },
  );

  it.each(sites.filter((s) => s.androidFade !== true && s.soft !== true))(
    "$name ripples over its content on Android",
    async (site) => {
      Platform.OS = "android";
      await render(site.element());
      const node = site.find();
      const expected = site.on === "accent" ? color.overlay.rippleOnAccent : color.overlay.ripple;
      expect(node.props.nativeForegroundAndroid).toMatchObject({
        type: "RippleAndroid",
        borderless: false,
        color: processColor(expected),
      });
      expect(node.props.nativeBackgroundAndroid).toBeUndefined();
      const style = flat(node);
      expect(style.overflow).toBe("hidden");
      expect(style).not.toHaveProperty("opacity");
      if (site.shape === "round") expect(style.borderRadius).toBe(radius.full);
      if (site.shape === "rect") expect(style).not.toHaveProperty("borderRadius");
    },
  );
});
