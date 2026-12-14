// apps/mobile/test/screens/settings/ModelSheet.test.tsx
//
// Tests for the model sheet.
//
// Tested:
// - ModelSheet
//
// What is covered:
// - loading while the AI is asked
// - the list: the recommended model first with its Recommended badge, the chosen one checked, the foot line
// - choosing a model stores it and closes
// - the expected empty list, a key the AI no longer accepts, and an error with retry
// - the sheet in Spanish
//
// Run with: pnpm --filter @beatly/mobile test -- ModelSheet
//
// SEE: apps/mobile/src/screens/settings/ModelSheet.tsx

import type { HttpPort } from "@beatly/core";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { i18n } from "../../../src/adapters/i18n.ts";
import { resources } from "../../../src/i18n/resources.ts";
import { ModelSheet } from "../../../src/screens/settings/ModelSheet.tsx";
import { createTestQueryClient } from "../../helpers/queryClient.ts";
import { makeCore, memoryAiKeyStore, memoryStorage, Wrapper } from "../../helpers/core.tsx";
import { Insets } from "../../helpers/insets.tsx";

const RECORD = JSON.stringify({ v: 1, provider: "claude", key: "sk-ant-FAKE-not-a-real-key-0000" });
const SELECTION = JSON.stringify({
  provider: "claude",
  model: { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
  recommendedId: "claude-sonnet-5-5",
});
const t = resources.en.settings;

const LIST = {
  data: [
    { id: "claude-haiku-5-5", display_name: "Claude Haiku 5.5", lifecycle: "active" },
    { id: "claude-sonnet-5-5", display_name: "Claude Sonnet 5.5", lifecycle: "active" },
  ],
};

afterEach(async () => {
  await i18n.changeLanguage("en");
});

const answering = (status: number, body: unknown): HttpPort => ({
  send: () => Promise.resolve({ status, headers: {}, body: JSON.stringify(body) }),
});

async function setup(http: HttpPort) {
  const onClose = jest.fn();
  const storage = memoryStorage({ "beatly-ai-selection": SELECTION });
  const { core } = makeCore({
    aiKeyStore: memoryAiKeyStore(RECORD).port,
    aiKeyHttp: http,
    storage,
  });
  await render(
    <Wrapper core={core} client={createTestQueryClient()}>
      <Insets>
        <ModelSheet visible onClose={onClose} onClosed={jest.fn()} />
      </Insets>
    </Wrapper>,
  );
  return { onClose, storage };
}

describe("ModelSheet", () => {
  it("draws the loading state while the AI is asked", async () => {
    let release: () => void = () => undefined;
    await setup({
      send: () =>
        new Promise((resolve) => {
          release = () => {
            resolve({ status: 200, headers: {}, body: JSON.stringify(LIST) });
          };
        }),
    });
    expect(await screen.findByRole("progressbar")).toBeTruthy();
    expect(screen.getByText(t.ai.modelSheet.title)).toBeTruthy();
    // Settles the request, so its timeout timer is cleared.
    await act(async () => {
      release();
      await Promise.resolve();
    });
    expect(await screen.findByTestId("ai-model-claude-sonnet-5-5")).toBeTruthy();
  });

  it("lists the models with the recommended one first and badged, the chosen one checked, and the foot line", async () => {
    await setup(answering(200, LIST));
    expect(await screen.findByTestId("ai-model-claude-sonnet-5-5")).toBeTruthy();
    const rows = screen.getAllByRole("radio");
    expect(rows.map((row) => String(row.props.accessibilityLabel))).toEqual([
      "Claude Sonnet 5.5",
      "Claude Haiku 5.5",
    ]);
    expect(screen.getAllByText(t.ai.recommended)).toHaveLength(1);
    expect(screen.getByTestId("ai-model-claude-haiku-5-5").props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(screen.getByTestId("ai-model-claude-sonnet-5-5").props.accessibilityState).toMatchObject(
      { selected: false },
    );
    expect(screen.getByText(t.ai.modelSheet.footer)).toBeTruthy();
  });

  it("stores the chosen model and closes", async () => {
    const { onClose, storage } = await setup(answering(200, LIST));
    await fireEvent.press(await screen.findByTestId("ai-model-claude-sonnet-5-5"));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(JSON.parse((await storage.get("beatly-ai-selection")) ?? "")).toEqual({
      provider: "claude",
      model: { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
      recommendedId: "claude-sonnet-5-5",
    });
  });

  it("draws the empty list as a message, not an error", async () => {
    await setup(answering(200, { data: [] }));
    expect(await screen.findByText(t.ai.modelSheet.empty)).toBeTruthy();
    expect(screen.queryByRole("button", { name: resources.en.common.retry })).toBeNull();
  });

  it("draws the not valid message when the AI no longer accepts the key", async () => {
    await setup(answering(401, {}));
    expect(await screen.findByText(t.ai.invalid)).toBeTruthy();
  });

  it("draws an error with retry when the AI cannot be reached, and lists on retry", async () => {
    let status = 500;
    const http: HttpPort = {
      send: () =>
        Promise.resolve({
          status,
          headers: {},
          body: JSON.stringify(status === 200 ? LIST : {}),
        }),
    };
    await setup(http);
    const retry = await screen.findByRole("button", { name: resources.en.common.retry });
    status = 200;
    await act(async () => {
      await fireEvent.press(retry);
    });
    expect(await screen.findByTestId("ai-model-claude-sonnet-5-5")).toBeTruthy();
  });

  it("draws the sheet in Spanish", async () => {
    await i18n.changeLanguage("es");
    await setup(answering(200, LIST));
    expect(await screen.findByText(resources.es.settings.ai.modelSheet.title)).toBeTruthy();
    expect(await screen.findByText(resources.es.settings.ai.recommended)).toBeTruthy();
  });
});
