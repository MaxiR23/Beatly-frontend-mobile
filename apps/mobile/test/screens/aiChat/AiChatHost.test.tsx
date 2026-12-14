// apps/mobile/test/screens/aiChat/AiChatHost.test.tsx
//
// Tests for the AI chat host.
//
// Tested:
// - AiChatHost, with the launcher it provides
//
// What is covered:
// - without an active key the launcher opens nothing: no chat, no panel, nothing of the AI drawn
// - with an active key the launcher opens the chat over the content, which stays mounted behind it
// - closing from the chat: the panel stays through the close animation and is gone at its end
// - the conversation is erased when the chat closes (the session feedback sheet having asked that day already): reopening shows the empty state and none of the earlier messages
// - reopening while the close animation has not finished (from the tab and with a track): the earlier messages are gone and the next question is sent with an empty history
// - the chat closing by itself when the key is removed while it is open
//
// Run with: pnpm --filter @beatly/mobile test -- AiChatHost
//
// SEE: apps/mobile/src/screens/aiChat/AiChatHost.tsx

import { AI_FEEDBACK_DAY_KEY } from "@beatly/core";
import { afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Animated, Pressable, Text } from "react-native";

import { i18n } from "../../../src/adapters/i18n.ts";
import { aiKeyQueryKey } from "../../../src/queries/useAiKey.ts";
import { resources } from "../../../src/i18n/resources.ts";
import { useAiChat } from "../../../src/screens/aiChat/aiChatContext.ts";
import { AiChatHost } from "../../../src/screens/aiChat/AiChatHost.tsx";
import { createTestQueryClient } from "../../helpers/queryClient.ts";
import { makeCore, Wrapper } from "../../helpers/core.tsx";
import { Insets } from "../../helpers/insets.tsx";
import { activeAi, answerOf, track } from "./aiChatHelpers.tsx";

const en = resources.en.aiChat;
const realTiming = Animated.timing;
const timing = jest.spyOn(Animated, "timing");

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

afterEach(() => {
  timing.mockReset();
  timing.mockImplementation(realTiming);
});

// Holds every Animated.timing until the test ends it, so the close can be seen half way.
function holdTimings() {
  const dones: (((result: { finished: boolean }) => void) | undefined)[] = [];
  timing.mockImplementation(() => ({
    start: (done?: (result: { finished: boolean }) => void) => {
      dones.push(done);
    },
    stop: jest.fn(),
    reset: jest.fn(),
  }));
  return {
    finishLast: () =>
      act(() => {
        dones.at(-1)?.({ finished: true });
      }),
  };
}

function Opener() {
  const chat = useAiChat();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="open chat"
      onPress={() => {
        chat.open();
      }}
    >
      <Text>behind</Text>
    </Pressable>
  );
}

function TrackOpener() {
  const chat = useAiChat();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="open chat with track"
      onPress={() => {
        chat.open({ track });
      }}
    >
      <Text>behind with track</Text>
    </Pressable>
  );
}

async function setup(options: { active: boolean }) {
  const ai = activeAi();
  const ctx = makeCore({
    aiAsk: () => Promise.resolve(answerOf("a private reply")),
    ...(options.active ? { aiKeyStore: ai.aiKeyStore, storage: ai.storage } : {}),
  });
  const client = createTestQueryClient();
  await render(
    <Wrapper core={ctx.core} client={client}>
      <Insets>
        <AiChatHost>
          <Opener />
          <TrackOpener />
        </AiChatHost>
      </Insets>
    </Wrapper>,
  );
  return { ...ctx, client, ai };
}

const open = () => fireEvent.press(screen.getByRole("button", { name: "open chat" }));

describe("the AI chat host", () => {
  it("opens nothing without an active key", async () => {
    await setup({ active: false });
    await open();
    expect(screen.queryByTestId("ai-chat")).toBeNull();
    expect(screen.queryByText(en.title)).toBeNull();
    expect(screen.getByText("behind")).toBeTruthy();
  });

  it("opens the chat over the content with an active key", async () => {
    const { client } = await setup({ active: true });
    await waitFor(() => {
      expect(client.getQueryData(aiKeyQueryKey)).toBeDefined();
    });
    await open();
    expect(await screen.findByTestId("ai-chat")).toBeTruthy();
    expect(screen.getByText(en.title)).toBeTruthy();
    expect(screen.getByText("behind", { includeHiddenElements: true })).toBeTruthy();
  });

  it("keeps the chat through its close animation and removes it at the end", async () => {
    const { client } = await setup({ active: true });
    await waitFor(() => {
      expect(client.getQueryData(aiKeyQueryKey)).toBeDefined();
    });
    await open();
    await screen.findByTestId("ai-chat");
    const held = holdTimings();
    await fireEvent.press(screen.getByRole("button", { name: en.close }));
    expect(screen.getByTestId("ai-chat")).toBeTruthy();
    await held.finishLast();
    expect(screen.queryByTestId("ai-chat")).toBeNull();
  });

  it("erases the conversation when the chat closes", async () => {
    const { client, ai } = await setup({ active: true });
    // The session feedback sheet was already asked today, so closing goes straight through.
    const today = new Date();
    const day = `${String(today.getFullYear())}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    await ai.storage.set(AI_FEEDBACK_DAY_KEY, day);
    await waitFor(() => {
      expect(client.getQueryData(aiKeyQueryKey)).toBeDefined();
    });
    await open();
    await fireEvent.changeText(await screen.findByLabelText(en.fieldLabel), "my private question");
    await fireEvent.press(screen.getByRole("button", { name: en.send }));
    expect(await screen.findByText("a private reply")).toBeTruthy();
    expect(screen.getByText("my private question")).toBeTruthy();

    const held = holdTimings();
    await fireEvent.press(screen.getByRole("button", { name: en.close }));
    // The day flag is read before the chat closes.
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
    });
    await held.finishLast();
    expect(screen.queryByText("my private question")).toBeNull();
    expect(screen.queryByText("a private reply")).toBeNull();

    timing.mockImplementation(realTiming);
    await open();
    expect(await screen.findByText(en.general.heading)).toBeTruthy();
    expect(screen.queryByText("my private question")).toBeNull();
    expect(screen.queryByText("a private reply")).toBeNull();
  });

  it.each(["from the tab", "with a track"] as const)(
    "starts a fresh conversation when reopened %s while it is still closing",
    async (how) => {
      const { client, ai, aiAsk } = await setup({ active: true });
      const today = new Date();
      const day = `${String(today.getFullYear())}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
      await ai.storage.set(AI_FEEDBACK_DAY_KEY, day);
      await waitFor(() => {
        expect(client.getQueryData(aiKeyQueryKey)).toBeDefined();
      });
      await open();
      await fireEvent.changeText(
        await screen.findByLabelText(en.fieldLabel),
        "my private question",
      );
      await fireEvent.press(screen.getByRole("button", { name: en.send }));
      expect(await screen.findByText("a private reply")).toBeTruthy();

      holdTimings();
      await fireEvent.press(screen.getByRole("button", { name: en.close }));
      await act(async () => {
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        });
      });
      // The close never finishes: the chat is opened again half way through it.
      await fireEvent.press(
        screen.getByRole("button", {
          name: how === "from the tab" ? "open chat" : "open chat with track",
          includeHiddenElements: true,
        }),
      );
      expect(screen.queryByText("my private question")).toBeNull();
      expect(screen.queryByText("a private reply")).toBeNull();

      await fireEvent.changeText(await screen.findByLabelText(en.fieldLabel), "a new question");
      await fireEvent.press(screen.getByRole("button", { name: en.send }));
      await waitFor(() => {
        expect(aiAsk).toHaveBeenCalledTimes(2);
      });
      expect(aiAsk.mock.calls[1]?.[0].history).toEqual([]);
    },
  );

  it("closes by itself when the key is removed while the chat is open", async () => {
    const { client, core, ai } = await setup({ active: true });
    await waitFor(() => {
      expect(client.getQueryData(aiKeyQueryKey)).toBeDefined();
    });
    await open();
    await screen.findByTestId("ai-chat");
    const held = holdTimings();
    await act(async () => {
      await core.aiKey.remove();
      await client.invalidateQueries({ queryKey: aiKeyQueryKey });
    });
    expect(ai.memory.read()).toBeNull();
    await held.finishLast();
    await waitFor(() => {
      expect(screen.queryByTestId("ai-chat")).toBeNull();
    });
  });
});
