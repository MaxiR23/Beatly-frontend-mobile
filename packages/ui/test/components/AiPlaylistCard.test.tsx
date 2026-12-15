// packages/ui/test/components/AiPlaylistCard.test.tsx
//
// Tests for the AiPlaylistCard.
//
// Tested:
// - AiPlaylistCard
//
// What is covered:
// - the card is color.surface.raised with a color.surface.border hairline (border.width), radius.lg on every corner, and stretches
// - the intro is plain text above the card, outside it
// - the intro, the title and the meta line drawn, the cover slot drawn
// - the two buttons: play and save call their callbacks
// - saving: save is busy and cannot be pressed
// - saved: save shows its saved label and is disabled
// - halo: one timing (motion.aiChat.halo delay and duration, native driver) and the two layers, the glow (color.ai.halo, shadow.aiHalo.blurRadius) behind and the focus border (color.ai.focus) over, taking no touch; without halo, no layer and no timing; a halo turning false during the run does not stop it; reduce motion draws no layer and runs no timing
// - onOpen: the summary (cover, title and meta) is one button read by the title, while the intro, Play, Save (also disabled once saved) and the footer never open it; without onOpen there is no open button
// - the error and footer slots: drawn when given, the divider only with a footer
//
// Run with: pnpm --filter @beatly/ui test -- AiPlaylistCard
//
// SEE: packages/ui/src/components/AiPlaylistCard.tsx

import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { Animated, Text } from "react-native";

import { AiPlaylistCard } from "../../src/components/AiPlaylistCard.tsx";
import { border } from "../../src/tokens/border.ts";
import { color } from "../../src/tokens/color.ts";
import { motion } from "../../src/tokens/motion.ts";
import { radius } from "../../src/tokens/radius.ts";
import { shadow } from "../../src/tokens/shadow.ts";
import { flatStyle } from "../helpers/flatStyle.ts";

const timing = jest.spyOn(Animated, "timing");

afterEach(() => {
  timing.mockClear();
});

function card(over: Partial<React.ComponentProps<typeof AiPlaylistCard>> = {}) {
  return (
    <AiPlaylistCard
      intro="I made you this playlist:"
      cover={<Text>cover</Text>}
      title="Night drive"
      meta="Beatly · 10 songs"
      playLabel="Play"
      onPlay={() => undefined}
      saveLabel="Save"
      onSave={() => undefined}
      saving={false}
      saved={false}
      savedLabel="Saved"
      {...over}
    />
  );
}

describe("AiPlaylistCard", () => {
  it("draws the intro, the cover, the title and the meta line", async () => {
    await render(card());
    expect(screen.getByText("I made you this playlist:")).toBeTruthy();
    expect(screen.getByText("cover")).toBeTruthy();
    expect(screen.getByText("Night drive")).toBeTruthy();
    expect(screen.getByText("Beatly · 10 songs")).toBeTruthy();
  });

  it("calls onPlay and onSave from their buttons", async () => {
    const onPlay = jest.fn();
    const onSave = jest.fn();
    await render(card({ onPlay, onSave }));
    await fireEvent.press(screen.getByRole("button", { name: "Play" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("does not save while saving", async () => {
    const onSave = jest.fn();
    await render(card({ onSave, saving: true }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save" })).toBeBusy();
  });

  it("shows the saved label, disabled, once saved", async () => {
    const onSave = jest.fn();
    await render(card({ onSave, saved: true }));
    const button = screen.getByRole("button", { name: "Saved" });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("draws the error and the footer slots, with the divider only for a footer", async () => {
    const { rerender } = await render(card({ error: <Text>boom</Text> }));
    expect(screen.getByText("boom")).toBeTruthy();
    expect(screen.queryByTestId("ai-playlist-card-divider")).toBeNull();
    await rerender(card({ footer: <Text>rate it</Text> }));
    expect(screen.getByText("rate it")).toBeTruthy();
    expect(screen.getByTestId("ai-playlist-card-divider")).toBeTruthy();
  });

  it("opens from the summary, not from the intro, Play or Save", async () => {
    const onOpen = jest.fn();
    const onPlay = jest.fn();
    const onSave = jest.fn();
    await render(card({ onOpen, onPlay, onSave, testID: "card" }));
    await fireEvent.press(screen.getByRole("button", { name: "Night drive" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText("I made you this playlist:"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole("button", { name: "Play" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("does not open the card from the disabled Saved button", async () => {
    const onOpen = jest.fn();
    const onSave = jest.fn();
    await render(card({ onOpen, onSave, saved: true, savedLabel: "Saved" }));
    await fireEvent.press(screen.getByRole("button", { name: "Saved" }));
    expect(onOpen).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("exposes the summary as a button labelled by the title while Play and Save stay separate", async () => {
    await render(card({ onOpen: () => undefined }));
    const names = screen.getAllByRole("button").map((b) => b.props.accessibilityLabel as unknown);
    expect(screen.getByRole("button", { name: "Night drive" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
    expect(names.filter((n) => n === "Night drive")).toHaveLength(1);
  });

  it("is exactly as before without onOpen: no summary button", async () => {
    await render(card({ testID: "card" }));
    expect(screen.queryByRole("button", { name: "Night drive" })).toBeNull();
    expect(screen.queryByTestId("ai-playlist-card-open")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("is the raised surface with a hairline and radius.lg on every corner, and stretches", async () => {
    await render(card({ testID: "card" }));
    const style = flatStyle(screen.getByTestId("card").props.style);
    expect(style.backgroundColor).toBe(color.surface.raised);
    expect(style.borderWidth).toBe(border.width);
    expect(style.borderColor).toBe(color.surface.border);
    expect(style.borderRadius).toBe(radius.lg);
    expect(style.borderBottomLeftRadius).toBeUndefined();
    const block = screen.getByTestId("card").parent?.parent;
    expect(flatStyle(block?.props.style).alignSelf).toBe("stretch");
  });

  it("draws the intro above the card, outside it", async () => {
    await render(card({ testID: "card" }));
    expect(within(screen.getByTestId("card")).queryByText("I made you this playlist:")).toBeNull();
    expect(screen.getByText("I made you this playlist:")).toBeTruthy();
  });

  describe("halo", () => {
    it("runs one timing and draws the glow behind and the focus border over, with no touch", async () => {
      await render(card({ halo: true }));
      expect(timing).toHaveBeenCalledTimes(1);
      expect(timing.mock.calls[0]?.[1]).toMatchObject({
        toValue: 1,
        delay: motion.aiChat.halo.delay,
        duration: motion.aiChat.halo.duration,
        useNativeDriver: true,
      });
      const glow = screen.getByTestId("ai-playlist-card-halo");
      expect(glow.props.pointerEvents).toBe("none");
      expect(flatStyle(glow.props.style).boxShadow).toEqual([
        {
          offsetX: 0,
          offsetY: 0,
          blurRadius: shadow.aiHalo.blurRadius,
          color: color.ai.halo,
        },
      ]);
      const focus = screen.getByTestId("ai-playlist-card-focus");
      expect(focus.props.pointerEvents).toBe("none");
      expect(flatStyle(focus.props.style).borderColor).toBe(color.ai.focus);
      expect(flatStyle(focus.props.style).borderWidth).toBe(border.width);
    });

    it("draws no layer and runs no timing without halo", async () => {
      await render(card());
      expect(timing).not.toHaveBeenCalled();
      expect(screen.queryByTestId("ai-playlist-card-halo")).toBeNull();
      expect(screen.queryByTestId("ai-playlist-card-focus")).toBeNull();
    });

    it("is not stopped when halo turns false during the run, nor replayed", async () => {
      const { rerender } = await render(card({ halo: true }));
      const run = timing.mock.results[0]?.value as Animated.CompositeAnimation;
      const stop = jest.spyOn(run, "stop");
      await rerender(card({ halo: false }));
      expect(stop).not.toHaveBeenCalled();
      expect(timing).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("ai-playlist-card-halo")).toBeTruthy();
    });

    it("draws no layer and runs no timing under reduce motion", async () => {
      await render(card({ halo: true, reduceMotion: true }));
      expect(timing).not.toHaveBeenCalled();
      expect(screen.queryByTestId("ai-playlist-card-halo")).toBeNull();
      expect(screen.queryByTestId("ai-playlist-card-focus")).toBeNull();
    });
  });
});
