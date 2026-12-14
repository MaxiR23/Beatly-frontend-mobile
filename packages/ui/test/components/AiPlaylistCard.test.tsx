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
// - onOpen: the intro and the summary (cover, title and meta) are one button read by the title, while Play, Save (also disabled once saved) and the footer never open it; without onOpen there is no open button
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

  it("opens from the intro and the summary, not from Play or Save", async () => {
    const onOpen = jest.fn();
    const onPlay = jest.fn();
    const onSave = jest.fn();
    await render(card({ onOpen, onPlay, onSave, testID: "card" }));
    await fireEvent.press(screen.getByRole("button", { name: "Night drive" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText("I made you this playlist:"));
    expect(onOpen).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByRole("button", { name: "Play" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(2);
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
});
