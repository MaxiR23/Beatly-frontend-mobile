// apps/mobile/test/screens/settings/ProviderSheet.test.tsx
//
// Tests for the AI sheet.
//
// Tested:
// - ProviderSheet
//
// What is covered:
// - the three AIs with their company and no logo, the chosen one checked, the foot notice that switching deletes the previous key
// - choosing another AI removes the key from the secure store, stores the choice, tells the screen and closes
// - choosing the AI already chosen only closes, keeping the key
// - a failure removing the key draws the generic error, keeps the sheet open and the key stored
// - the sheet in Spanish
//
// Run with: pnpm --filter @beatly/mobile test -- ProviderSheet
//
// SEE: apps/mobile/src/screens/settings/ProviderSheet.tsx

import type { AiKeyStorePort } from "@beatly/core";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { i18n } from "../../../src/adapters/i18n.ts";
import { resources } from "../../../src/i18n/resources.ts";
import { ProviderSheet } from "../../../src/screens/settings/ProviderSheet.tsx";
import { createTestQueryClient } from "../../helpers/queryClient.ts";
import { makeCore, memoryAiKeyStore, memoryStorage, Wrapper } from "../../helpers/core.tsx";
import { Insets } from "../../helpers/insets.tsx";

const KEY = "sk-ant-FAKE-not-a-real-key-0000";
const t = resources.en.settings;

afterEach(async () => {
  await i18n.changeLanguage("en");
});

async function setup(store: AiKeyStorePort = memoryAiKeyStore(KEY).port, selected = "claude") {
  const onClose = jest.fn();
  const onClosed = jest.fn();
  const onChosen = jest.fn();
  const storage = memoryStorage();
  const { core } = makeCore({ aiKeyStore: store, storage });
  await render(
    <Wrapper core={core} client={createTestQueryClient()}>
      <Insets>
        <ProviderSheet
          visible
          selected={selected as "claude"}
          onClose={onClose}
          onClosed={onClosed}
          onChosen={onChosen}
        />
      </Insets>
    </Wrapper>,
  );
  return { onClose, onChosen, storage };
}

describe("ProviderSheet", () => {
  it("draws the three AIs with their company and no logo, the chosen one checked, and the foot notice", async () => {
    await setup(undefined, "openai");
    expect(await screen.findByText(t.ai.providerSheet.title)).toBeTruthy();
    expect(screen.getByText(t.ai.providerSheet.subtitle)).toBeTruthy();
    for (const name of ["Claude", "ChatGPT", "Gemini"]) expect(screen.getByText(name)).toBeTruthy();
    for (const company of ["Anthropic", "OpenAI", "Google"]) {
      expect(screen.getByText(company)).toBeTruthy();
    }
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByTestId("ai-provider-openai").props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(screen.getByTestId("ai-provider-claude").props.accessibilityState).toMatchObject({
      selected: false,
    });
    expect(screen.queryByTestId("picture")).toBeNull();
    expect(screen.getByText(t.ai.providerSheet.notice)).toBeTruthy();
  });

  it("removes the key, stores the choice, tells the screen and closes when another AI is chosen", async () => {
    const memory = memoryAiKeyStore(KEY);
    const { onClose, onChosen, storage } = await setup(memory.port);
    await fireEvent.press(await screen.findByTestId("ai-provider-gemini"));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(onChosen).toHaveBeenCalledTimes(1);
    expect(memory.read()).toBeNull();
    expect(JSON.parse((await storage.get("beatly-ai-selection")) ?? "")).toEqual({
      provider: "gemini",
      model: null,
      recommendedId: null,
    });
  });

  it("only closes, keeping the key, when the chosen AI is pressed", async () => {
    const memory = memoryAiKeyStore(KEY);
    const { onClose, onChosen } = await setup(memory.port);
    await fireEvent.press(await screen.findByTestId("ai-provider-claude"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onChosen).not.toHaveBeenCalled();
    expect(memory.read()).toBe(KEY);
  });

  it("draws the generic error and stays open when the key cannot be removed", async () => {
    const memory = memoryAiKeyStore(KEY);
    const store: AiKeyStorePort = {
      ...memory.port,
      remove: () => Promise.reject(new Error("keystore down")),
    };
    const { onClose, onChosen } = await setup(store);
    await fireEvent.press(await screen.findByTestId("ai-provider-openai"));
    expect(await screen.findByText(resources.en.common.error.generic)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(onChosen).not.toHaveBeenCalled();
    expect(memory.read()).toBe(KEY);
    expect(screen.queryByText("keystore down")).toBeNull();
  });

  it("draws the sheet in Spanish", async () => {
    await i18n.changeLanguage("es");
    await setup();
    expect(await screen.findByText(resources.es.settings.ai.providerSheet.title)).toBeTruthy();
    expect(screen.getByText(resources.es.settings.ai.providerSheet.notice)).toBeTruthy();
  });
});
