// apps/mobile/test/screens/aiChat/PlaylistFeedback.test.tsx
//
// Tests for the feedback line of an AI playlist card.
//
// Tested:
// - PlaylistFeedback
//
// What is covered:
// - the question with its two thumbs; thumbs up sends at once with the user's request, the AI, the model and the amounts requested and found, and shows the thanks
// - thumbs down sends nothing yet and shows "What went wrong?" with the four reasons; a reason sends "down" with its contract value, once, and shows the thanks
// - after the playlist was saved its id goes with the feedback
// - a failed send (rate limited, transport failure) still shows the thanks and no error text, and still hands the vote to onVote
// - a card with a stored vote draws the thanks and no thumbs, and sends nothing
// - each choice calls onVote once with the vote (up, or down with its reason)
//
// Run with: pnpm --filter @beatly/mobile test -- PlaylistFeedback
//
// SEE: apps/mobile/src/screens/aiChat/PlaylistFeedback.tsx

import type { AiPlaylistVote, HttpOutcome } from "@beatly/core";
import { beforeAll, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { i18n } from "../../../src/adapters/i18n.ts";
import { resources } from "../../../src/i18n/resources.ts";
import { PlaylistFeedback } from "../../../src/screens/aiChat/PlaylistFeedback.tsx";
import { makeCore, Wrapper } from "../../helpers/core.tsx";

const en = resources.en.aiChat;

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

const origin = {
  prompt: "rap for the gym",
  provider: "claude",
  model: "claude-sonnet-5-5",
} as const;

async function setup(
  options: {
    outcome?: HttpOutcome<null>;
    savedPlaylistId?: string;
    vote?: AiPlaylistVote | null;
  } = {},
) {
  const { outcome } = options;
  const ctx = makeCore(
    outcome !== undefined ? { sendFeedback: () => Promise.resolve(outcome) } : {},
  );
  const onVote = jest.fn<(vote: AiPlaylistVote) => void>();
  await render(
    <Wrapper core={ctx.core}>
      <PlaylistFeedback
        origin={origin}
        tracksRequested={12}
        tracksFound={9}
        savedPlaylistId={options.savedPlaylistId ?? null}
        vote={options.vote ?? null}
        onVote={onVote}
      />
    </Wrapper>,
  );
  return { ...ctx, onVote };
}

describe("PlaylistFeedback", () => {
  it("asks first and sends nothing", async () => {
    const ctx = await setup();
    expect(screen.getByText(en.feedback.question)).toBeTruthy();
    expect(screen.getByRole("button", { name: en.feedback.up })).toBeTruthy();
    expect(screen.getByRole("button", { name: en.feedback.down })).toBeTruthy();
    expect(ctx.sendFeedback).not.toHaveBeenCalled();
  });

  it("thumbs up sends the request, the AI, the model and the amounts, and thanks", async () => {
    const ctx = await setup();
    await fireEvent.press(screen.getByRole("button", { name: en.feedback.up }));
    expect(ctx.sendFeedback).toHaveBeenCalledTimes(1);
    expect(ctx.sendFeedback).toHaveBeenCalledWith({
      kind: "playlist",
      vote: "up",
      reason: undefined,
      provider: "claude",
      model: "claude-sonnet-5-5",
      prompt: "rap for the gym",
      tracksRequested: 12,
      tracksFound: 9,
      playlistId: undefined,
    });
    expect(screen.getByText(en.feedback.thanks)).toBeTruthy();
    expect(screen.queryByText(en.feedback.question)).toBeNull();
  });

  it("with a stored vote draws the thanks and no thumbs, and sends nothing", async () => {
    const ctx = await setup({ vote: { vote: "up" } });
    expect(screen.getByText(en.feedback.thanks)).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.feedback.up })).toBeNull();
    expect(screen.queryByRole("button", { name: en.feedback.down })).toBeNull();
    expect(ctx.sendFeedback).not.toHaveBeenCalled();
    expect(ctx.onVote).not.toHaveBeenCalled();
  });

  it("thumbs up calls onVote with up and sends once", async () => {
    const ctx = await setup();
    await fireEvent.press(screen.getByRole("button", { name: en.feedback.up }));
    expect(ctx.onVote).toHaveBeenCalledTimes(1);
    expect(ctx.onVote).toHaveBeenCalledWith({ vote: "up" });
    expect(ctx.sendFeedback).toHaveBeenCalledTimes(1);
  });

  it("thumbs down shows the four reasons and sends nothing until one is chosen", async () => {
    const ctx = await setup();
    await fireEvent.press(screen.getByRole("button", { name: en.feedback.down }));
    expect(screen.getByText(en.feedback.whatFailed)).toBeTruthy();
    for (const label of Object.values(en.feedback.reasons)) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
    expect(ctx.sendFeedback).not.toHaveBeenCalled();
  });

  it.each([
    ["notWhatIAsked", "not_what_i_asked"],
    ["missingSongs", "missing_songs"],
    ["wrongSongs", "wrong_songs"],
    ["other", "other"],
  ] as const)("the reason %s sends down with %s once and thanks", async (key, value) => {
    const ctx = await setup();
    await fireEvent.press(screen.getByRole("button", { name: en.feedback.down }));
    await fireEvent.press(screen.getByRole("button", { name: en.feedback.reasons[key] }));
    expect(ctx.sendFeedback).toHaveBeenCalledTimes(1);
    expect(ctx.sendFeedback.mock.calls[0]?.[0]).toMatchObject({
      kind: "playlist",
      vote: "down",
      reason: value,
    });
    expect(ctx.onVote).toHaveBeenCalledTimes(1);
    expect(ctx.onVote).toHaveBeenCalledWith({ vote: "down", reason: value });
    expect(screen.getByText(en.feedback.thanks)).toBeTruthy();
  });

  it("sends the saved playlist's id when it was saved", async () => {
    const ctx = await setup({ savedPlaylistId: "pl-1" });
    await fireEvent.press(screen.getByRole("button", { name: en.feedback.up }));
    expect(ctx.sendFeedback.mock.calls[0]?.[0]).toMatchObject({ playlistId: "pl-1" });
  });

  it.each([
    ["rate limited", { kind: "api_failure", reason: "rate_limited" } as const],
    ["a transport failure", { kind: "transport_failure", cause: "network" } as const],
  ])("%s still shows the thanks and no error", async (_name, outcome) => {
    const ctx = await setup({ outcome });
    await fireEvent.press(screen.getByRole("button", { name: en.feedback.up }));
    expect(ctx.onVote).toHaveBeenCalledWith({ vote: "up" });
    expect(ctx.sendFeedback).toHaveBeenCalledTimes(1);
    expect(screen.getByText(en.feedback.thanks)).toBeTruthy();
    expect(screen.queryByText(resources.en.common.error.generic)).toBeNull();
    expect(screen.queryByText(/rate_limited|network/)).toBeNull();
  });
});
