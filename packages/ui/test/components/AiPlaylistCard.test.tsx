// packages/ui/test/components/AiPlaylistCard.test.tsx
//
// Tests for the AiPlaylistCard.
//
// Tested:
// - AiPlaylistCard
//
// What is covered:
// - the intro, the title and the meta line drawn, the cover slot drawn
// - the two buttons: play and save call their callbacks
// - saving: save is busy and cannot be pressed
// - saved: save shows its saved label and is disabled
// - the error and footer slots: drawn when given, the divider only with a footer
//
// Run with: pnpm --filter @beatly/ui test -- AiPlaylistCard
//
// SEE: packages/ui/src/components/AiPlaylistCard.tsx

import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { AiPlaylistCard } from "../../src/components/AiPlaylistCard.tsx";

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
});
