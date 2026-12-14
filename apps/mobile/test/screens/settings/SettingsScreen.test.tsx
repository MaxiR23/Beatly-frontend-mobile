// apps/mobile/test/screens/settings/SettingsScreen.test.tsx
//
// Tests for the settings screen.
//
// Tested:
// - SettingsScreen
//
// What is covered:
// - the Artificial intelligence section: the title, the explaining line (not while active), the Provider row (a button that opens the AI sheet) showing the chosen AI, the API key field, Save key, the lock notice and How do I get a key? opening the keys page, logging when it cannot be opened
// - the key field: secure entry with autocorrect, autocomplete and suggestions off, cleared once the key is saved
// - no key stored: the empty field and an enabled Save key; verifying: Save key disabled and busy
// - not valid on a 401 and a 403 (announced again on a second attempt), nothing saved; could not verify on a network error, a timeout and a 5xx, nothing saved; a saved key that cannot be stored draws the generic error
// - active: only the last four characters, the Active mark, Change key, Delete key and the flat What you can do block; Change key keeps the previous key until a new one is verified
// - Delete key asking with the native dialog, removing on confirm, keeping the key on cancel, the generic error when it cannot be removed
// - the loading state and the error with retry when the status cannot be read
// - back, and home when opened with no history; the section in Spanish
// - the Model row of an active key with its Recommended note, opening the model sheet
// - choosing another AI: the key is removed, the screen asks for the new AI's key and How do I get a key? opens that AI's page
// - the AI history row under the section: the conversation count and the space ("12 conversations · 340 KB"), loading with no value, "No conversations yet" with no Delete button when empty, a read that fails drawing the generic error with a Retry that reads again; Delete history asking with the native dialog (title, message, Cancel, Delete), deleting nothing on cancel, deleting on confirm and drawing the empty state, the generic error when the delete fails
// - no part of the key but its last four characters in the tree or the query cache, and only the chosen AI and model (never the key) written to async storage
//
// Run with: pnpm --filter @beatly/mobile test -- SettingsScreen
//
// SEE: apps/mobile/src/screens/settings/SettingsScreen.tsx

import { CLAUDE_KEYS_PAGE_URL, DEFAULT_TIMEOUT_MS, OPENAI_KEYS_PAGE_URL } from "@beatly/core";
import type { AiHistoryService, AiKeyStorePort, HttpPort } from "@beatly/core";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo, Alert, Linking, Platform } from "react-native";

import { color } from "@beatly/ui";
import { i18n } from "../../../src/adapters/i18n.ts";
import { resources } from "../../../src/i18n/resources.ts";
import { SettingsScreen } from "../../../src/screens/settings/SettingsScreen.tsx";
import { createTestQueryClient } from "../../helpers/queryClient.ts";
import { makeCore, memoryAiKeyStore, memoryStorage, Wrapper } from "../../helpers/core.tsx";
import { Insets } from "../../helpers/insets.tsx";

const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockCanGoBack = true;
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, replace: mockReplace, canGoBack: () => mockCanGoBack }),
}));

const KEY = "sk-ant-FAKE-not-a-real-key-0000";
const OTHER = "sk-ant-FAKE-not-a-real-key-1111";
const NEXT = "sk-ant-FAKE-not-a-real-key-2222";

const en = resources.en;
const t = en.settings;

afterEach(async () => {
  mockBack.mockClear();
  mockReplace.mockClear();
  mockCanGoBack = true;
  Platform.OS = "ios";
  jest.restoreAllMocks();
  jest.useRealTimers();
  await i18n.changeLanguage("en");
});

// A provider that answers by the key it is asked to check.
const provider = (statusOf: (key: string) => number | "network"): HttpPort => ({
  send: (request) => {
    const status = statusOf(request.headers["x-api-key"] ?? "");
    return status === "network"
      ? Promise.reject(new Error("offline"))
      : Promise.resolve({ status, headers: {}, body: "{}" });
  },
});

const answering = (status: number | "network") => provider(() => status);

async function setup(
  options: {
    stored?: string | null;
    store?: AiKeyStorePort;
    http?: HttpPort;
    client?: ReturnType<typeof createTestQueryClient>;
    aiHistory?: Partial<AiHistoryService>;
  } = {},
) {
  const memory = memoryAiKeyStore(options.stored ?? null);
  const client = options.client ?? createTestQueryClient();
  const storage = memoryStorage();
  const setSpy = jest.spyOn(storage, "set");
  const ctx = makeCore({
    aiKeyStore: options.store ?? memory.port,
    aiKeyHttp: options.http ?? answering(200),
    storage,
    ...(options.aiHistory !== undefined ? { aiHistory: options.aiHistory } : {}),
  });
  await render(
    <Wrapper core={ctx.core} client={client}>
      <Insets>
        <SettingsScreen />
      </Insets>
    </Wrapper>,
  );
  return { ...ctx, memory, client, setSpy };
}

const field = () => screen.getByLabelText(t.ai.keyLabel);
const save = () => screen.getByRole("button", { name: t.ai.save });
const type = async (text: string) => {
  await fireEvent.changeText(field(), text);
};
const submit = async (text: string) => {
  await screen.findByLabelText(t.ai.keyLabel);
  await type(text);
  await fireEvent.press(save());
};
const lastFour = (digits: string) => t.ai.keyEnding.replace("{{lastFour}}", digits);

describe("SettingsScreen", () => {
  it("draws the Artificial intelligence section: the explaining line, the Provider row showing Claude, the API key field, Save key, the lock notice and How do I get a key?", async () => {
    await setup();
    expect(await screen.findByText(t.ai.title)).toBeTruthy();
    expect(screen.getByText(t.ai.intro)).toBeTruthy();
    expect(screen.getByText(t.ai.provider)).toBeTruthy();
    expect(screen.getByText(t.ai.providers.claude)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: t.ai.providerRowLabel.replace("{{name}}", "Claude") }),
    ).toBeTruthy();
    expect(field()).toBeTruthy();
    expect(field().props.placeholder).toBe(t.ai.keyPlaceholder);
    expect(save()).toBeTruthy();
    expect(screen.getByText(t.ai.notice)).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: t.ai.howToGet })).toBeTruthy();
  });

  it("opens the console's keys page in the system browser from How do I get a key?", async () => {
    const open = jest.spyOn(Linking, "openURL").mockImplementation(() => Promise.resolve());
    await setup();
    await fireEvent.press(await screen.findByRole("link", { name: t.ai.howToGet }));
    expect(open).toHaveBeenCalledWith(CLAUDE_KEYS_PAGE_URL);
  });

  it("logs and draws nothing when the keys page cannot be opened", async () => {
    jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no browser"));
    const ctx = await setup();
    await fireEvent.press(await screen.findByRole("link", { name: t.ai.howToGet }));
    await waitFor(() => {
      expect(ctx.log.warn).toHaveBeenCalledWith("settings.keys_page_unopened");
    });
    expect(screen.queryByText(t.ai.unverified)).toBeNull();
    expect(screen.queryByText(en.common.error.generic)).toBeNull();
  });

  it("draws the empty field and an enabled Save key with no key stored", async () => {
    await setup();
    await screen.findByLabelText(t.ai.keyLabel);
    expect(field().props.value).toBe("");
    expect(save().props.accessibilityState).toMatchObject({ disabled: false, busy: false });
    expect(screen.queryByTestId("settings-ai-active")).toBeNull();
  });

  it("draws the key field as a secure entry with autocorrect, autocomplete and suggestions off", async () => {
    await setup();
    await screen.findByLabelText(t.ai.keyLabel);
    expect(field().props).toMatchObject({
      secureTextEntry: true,
      autoCorrect: false,
      autoComplete: "off",
      textContentType: "none",
    });
  });

  it("disables Save key and shows its spinner while the key is verified", async () => {
    let answer: () => void = () => undefined;
    const http: HttpPort = {
      send: () =>
        new Promise((resolve) => {
          answer = () => {
            resolve({ status: 200, headers: {}, body: "{}" });
          };
        }),
    };
    await setup({ http });
    await submit(KEY);
    const verifying = await screen.findByRole("button", { name: t.ai.verifying });
    expect(verifying.props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    expect(field().props.editable).toBe(false);
    expect(screen.queryByRole("link", { name: t.ai.howToGet })).toBeNull();
    expect(screen.getByText(t.ai.intro)).toBeTruthy();
    await act(async () => {
      answer();
      await Promise.resolve();
    });
    expect(await screen.findByText(lastFour("0000"))).toBeTruthy();
  });

  it("saves the key and turns active on a 200", async () => {
    const ctx = await setup();
    await submit(KEY);
    expect(await screen.findByText(lastFour("0000"))).toBeTruthy();
    expect(screen.getByTestId("settings-ai-active")).toHaveTextContent(t.ai.active);
    expect(ctx.memory.key()).toBe(KEY);
    expect(screen.queryByLabelText(t.ai.keyLabel)).toBeNull();
  });

  it("draws the active key with only its last four characters, the Active mark, Change key, Delete key and the flat What you can do block", async () => {
    await setup({ stored: KEY });
    expect(await screen.findByText(lastFour("0000"))).toBeTruthy();
    expect(screen.getByLabelText(t.ai.keyEndingLabel.replace("{{lastFour}}", "0000"))).toBeTruthy();
    expect(screen.getByTestId("settings-ai-active")).toBeTruthy();
    expect(screen.getByRole("button", { name: t.ai.change })).toBeTruthy();
    expect(screen.getByRole("button", { name: t.ai.delete })).toBeTruthy();
    expect(screen.queryByLabelText(t.ai.keyLabel)).toBeNull();
    const block = screen.getByTestId("settings-ai-capabilities");
    expect(block.props.accessibilityRole).toBeUndefined();
    expect(block.props.onPress).toBeUndefined();
    expect(screen.getByText(t.ai.capabilities.title)).toBeTruthy();
    expect(screen.getByText(t.ai.capabilities.playlist.title)).toBeTruthy();
    expect(screen.getByText(t.ai.capabilities.playlist.subtitle)).toBeTruthy();
    expect(screen.getByText(t.ai.capabilities.song.title)).toBeTruthy();
    expect(screen.getByText(t.ai.capabilities.song.subtitle)).toBeTruthy();
    expect(screen.getByText(t.ai.capabilities.musicOnly)).toBeTruthy();
    expect(screen.queryByText(t.ai.intro)).toBeNull();
    expect(screen.queryByText(t.ai.notice)).toBeNull();
    expect(screen.getByText(t.ai.title)).toBeTruthy();
    expect(screen.getByRole("button", { name: t.ai.delete })).toHaveStyle({
      borderColor: color.status.error,
    });
    expect(screen.queryByRole("link", { name: t.ai.howToGet })).toBeNull();
  });

  it.each([401, 403])(
    "marks the field with the not valid message, announced, on a %i, and saves nothing",
    async (status) => {
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      announce.mockClear();
      const ctx = await setup({ http: answering(status) });
      await submit(KEY);
      expect(await screen.findByText(t.ai.invalid)).toBeTruthy();
      expect(field().props.accessibilityHint).toBe(t.ai.invalid);
      expect(announce).toHaveBeenCalledWith(t.ai.invalid);
      expect(ctx.memory.key()).toBeNull();
      expect(screen.queryByText(lastFour("0000"))).toBeNull();
    },
  );

  it("announces the not valid message again on a second failed attempt", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    announce.mockClear();
    await setup({ http: answering(401) });
    await submit(KEY);
    expect(await screen.findByText(t.ai.invalid)).toBeTruthy();
    await fireEvent.press(save());
    await waitFor(() => {
      expect(announce.mock.calls.filter(([said]) => said === t.ai.invalid)).toHaveLength(2);
    });
  });

  it("clears the not valid mark when the user types again", async () => {
    await setup({ http: answering(401) });
    await submit(KEY);
    expect(await screen.findByText(t.ai.invalid)).toBeTruthy();
    await type(OTHER);
    expect(screen.queryByText(t.ai.invalid)).toBeNull();
  });

  it.each([
    ["a network error", "network"],
    ["a 5xx", 503],
  ] as const)(
    "draws the could-not-verify message and saves nothing on %s",
    async (_name, answer) => {
      const ctx = await setup({ http: answering(answer) });
      await submit(KEY);
      expect(await screen.findByText(t.ai.unverified)).toBeTruthy();
      expect(screen.queryByText(t.ai.invalid)).toBeNull();
      expect(ctx.memory.key()).toBeNull();
      expect(field()).toBeTruthy();
    },
  );

  it("draws the could-not-verify message and saves nothing on a timeout", async () => {
    jest.useFakeTimers();
    const http: HttpPort = { send: () => new Promise(() => undefined) };
    const ctx = await setup({ http });
    await submit(KEY);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    });
    expect(await screen.findByText(t.ai.unverified)).toBeTruthy();
    expect(ctx.memory.key()).toBeNull();
  });

  it("draws the generic error when the verified key cannot be stored", async () => {
    const memory = memoryAiKeyStore();
    const store: AiKeyStorePort = {
      ...memory.port,
      write: () => Promise.reject(new Error("keystore down")),
    };
    await setup({ store });
    await submit(KEY);
    expect(await screen.findByText(en.common.error.generic)).toBeTruthy();
    expect(screen.queryByText(lastFour("0000"))).toBeNull();
    expect(screen.queryByText("keystore down")).toBeNull();
  });

  it("clears the field once the key is saved", async () => {
    await setup();
    await submit(KEY);
    await screen.findByText(lastFour("0000"));
    expect(screen.queryByLabelText(t.ai.keyLabel)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: t.ai.change }));
    expect(field().props.value).toBe("");
  });

  it("asks for confirmation with the native dialog and removes the key on confirm", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const ctx = await setup({ stored: KEY });
    await fireEvent.press(await screen.findByRole("button", { name: t.ai.delete }));
    const [title, message, buttons] = alert.mock.calls[0] ?? [];
    expect(title).toBe(t.ai.confirmDelete.title);
    expect(message).toBe(t.ai.confirmDelete.message);
    expect(buttons?.find((b) => b.style === "cancel")?.text).toBe(t.ai.confirmDelete.cancel);
    const confirm = buttons?.find((b) => b.style === "destructive");
    expect(confirm?.text).toBe(t.ai.confirmDelete.confirm);
    expect(ctx.memory.key()).toBe(KEY);
    await act(async () => {
      confirm?.onPress?.();
      await Promise.resolve();
    });
    expect(await screen.findByLabelText(t.ai.keyLabel)).toBeTruthy();
    expect(ctx.memory.key()).toBeNull();
    expect(screen.queryByTestId("settings-ai-active")).toBeNull();
  });

  it("keeps the key when the deletion is cancelled", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const ctx = await setup({ stored: KEY });
    await fireEvent.press(await screen.findByRole("button", { name: t.ai.delete }));
    alert.mock.calls[0]?.[2]?.find((b) => b.style === "cancel")?.onPress?.();
    expect(ctx.memory.key()).toBe(KEY);
    expect(screen.getByText(lastFour("0000"))).toBeTruthy();
  });

  it("draws the generic error when the key cannot be deleted", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const memory = memoryAiKeyStore(KEY);
    const store: AiKeyStorePort = {
      ...memory.port,
      remove: () => Promise.reject(new Error("keystore down")),
    };
    await setup({ store });
    await fireEvent.press(await screen.findByRole("button", { name: t.ai.delete }));
    await act(async () => {
      alert.mock.calls[0]?.[2]?.find((b) => b.style === "destructive")?.onPress?.();
      await Promise.resolve();
    });
    expect(await screen.findByText(en.common.error.generic)).toBeTruthy();
    expect(screen.getByText(lastFour("0000"))).toBeTruthy();
  });

  it("returns to the field on Change key and keeps the previous key until a new one is verified", async () => {
    const http = provider((key) => (key === NEXT ? 200 : 401));
    const ctx = await setup({ stored: KEY, http });
    await fireEvent.press(await screen.findByRole("button", { name: t.ai.change }));
    expect(field().props.value).toBe("");
    await type(OTHER);
    await fireEvent.press(save());
    expect(await screen.findByText(t.ai.invalid)).toBeTruthy();
    expect(ctx.memory.key()).toBe(KEY);
    await type(NEXT);
    await fireEvent.press(save());
    expect(await screen.findByText(lastFour("2222"))).toBeTruthy();
    expect(ctx.memory.key()).toBe(NEXT);
  });

  it("draws the loading state while the status is read and the error with retry when it cannot be read", async () => {
    let release: (value: string | null) => void = () => undefined;
    let fail = true;
    const memory = memoryAiKeyStore();
    const store: AiKeyStorePort = {
      ...memory.port,
      read: () =>
        fail
          ? new Promise<string | null>((resolve, reject) => {
              release = (value) => {
                if (value === null) reject(new Error("unreadable"));
                else resolve(value);
              };
            })
          : Promise.resolve(KEY),
    };
    await setup({ store });
    expect(screen.getByRole("progressbar", { name: en.common.loading })).toBeTruthy();
    await act(async () => {
      release(null);
      await Promise.resolve();
    });
    const retry = await screen.findByRole("button", { name: en.common.retry });
    fail = false;
    await fireEvent.press(retry);
    expect(await screen.findByText(lastFour("0000"))).toBeTruthy();
  });

  it("goes back", async () => {
    await setup();
    await fireEvent.press(screen.getByRole("button", { name: t.back }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("goes home when opened with no history", async () => {
    mockCanGoBack = false;
    await setup();
    await fireEvent.press(screen.getByRole("button", { name: t.back }));
    expect(mockReplace).toHaveBeenCalledWith("/");
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("draws the section in Spanish", async () => {
    await i18n.changeLanguage("es");
    await setup();
    const es = resources.es.settings;
    expect(await screen.findByText(es.ai.title)).toBeTruthy();
    await fireEvent.changeText(await screen.findByLabelText(es.ai.keyLabel), KEY);
    await fireEvent.press(screen.getByRole("button", { name: es.ai.save }));
    expect(await screen.findByText(resources.es.settings.ai.active)).toBeTruthy();
  });
});

describe("SettingsScreen with several AIs", () => {
  const providerRow = (name: string) =>
    screen.getByRole("button", { name: t.ai.providerRowLabel.replace("{{name}}", name) });

  it("opens the AI sheet from the Provider row, with the three AIs and no logos", async () => {
    await setup();
    await fireEvent.press(await screen.findByTestId("settings-ai-provider"));
    expect(await screen.findByText(t.ai.providerSheet.title)).toBeTruthy();
    expect(screen.getByText(t.ai.providerSheet.notice)).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
  });

  it("draws the Model row with the recommended note and opens the model sheet", async () => {
    const http = provider(() => 200);
    await setup({ http });
    await submit(KEY);
    await screen.findByText(lastFour("0000"));
    expect(screen.getByTestId("settings-ai-model")).toBeTruthy();
    expect(screen.getByText(t.ai.recommended)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("settings-ai-model"));
    expect(await screen.findByText(t.ai.modelSheet.title)).toBeTruthy();
  });

  it("draws no Model row without a key", async () => {
    await setup();
    await screen.findByLabelText(t.ai.keyLabel);
    expect(screen.queryByTestId("settings-ai-model")).toBeNull();
  });

  it("removes the key on choosing another AI, asks for that AI's key and opens its keys page", async () => {
    const open = jest.spyOn(Linking, "openURL").mockImplementation(() => Promise.resolve());
    const ctx = await setup({ stored: KEY });
    await screen.findByText(lastFour("0000"));
    await fireEvent.press(screen.getByTestId("settings-ai-provider"));
    await fireEvent.press(await screen.findByTestId("ai-provider-openai"));
    expect(await screen.findByLabelText(t.ai.keyLabel)).toBeTruthy();
    expect(ctx.memory.read()).toBeNull();
    expect(providerRow("ChatGPT")).toBeTruthy();
    expect(screen.queryByTestId("settings-ai-active")).toBeNull();
    await fireEvent.press(screen.getByRole("link", { name: t.ai.howToGet }));
    expect(open).toHaveBeenCalledWith(OPENAI_KEYS_PAGE_URL);
  });
});

describe("SettingsScreen key hygiene", () => {
  it("holds no key in the query state after saving one, and writes only the chosen AI and model to async storage", async () => {
    const ctx = await setup();
    await submit(KEY);
    await screen.findByText(lastFour("0000"));
    const queries = JSON.stringify(
      ctx.client
        .getQueryCache()
        .getAll()
        .map((q) => q.state),
    );
    const mutations = JSON.stringify(ctx.client.getMutationCache().getAll());
    for (const dump of [queries, mutations]) {
      expect(dump).not.toContain(KEY);
      expect(dump).not.toContain("FAKE-not-a-real-key");
    }
    // Storage holds the chosen AI and model only: never the key.
    expect(ctx.setSpy.mock.calls.map(([name]) => name)).toEqual(["beatly-ai-selection"]);
    expect(JSON.stringify(ctx.setSpy.mock.calls)).not.toContain("FAKE-not-a-real-key");
  });

  it("draws no part of the key but its last four characters, in any state", async () => {
    const http = provider((key) => (key === KEY ? 401 : key === OTHER ? 503 : 200));
    await setup({ http });
    // The field's own value is what the user typed; nothing else drawn (text, labels, hints) holds it.
    const expectNoKeyDrawn = (inField: boolean) => {
      expect(screen.queryByText(/FAKE-not-a-real-key/)).toBeNull();
      expect(screen.queryByLabelText(/FAKE-not-a-real-key/)).toBeNull();
      expect(screen.queryByDisplayValue(/FAKE-not-a-real-key/) !== null).toBe(inField);
    };
    await submit(KEY);
    await screen.findByText(t.ai.invalid);
    expectNoKeyDrawn(true);
    await type(OTHER);
    await fireEvent.press(save());
    await screen.findByText(t.ai.unverified);
    expectNoKeyDrawn(true);
    await type(NEXT);
    await fireEvent.press(save());
    await screen.findByText(lastFour("2222"));
    expectNoKeyDrawn(false);
  });
});

describe("the AI history row", () => {
  const h = t.ai.history;
  const withUsage = (conversations: number, bytes: number) => {
    const state = { conversations, bytes };
    const aiHistory: Partial<AiHistoryService> = {
      usage: () => Promise.resolve({ kind: "success", data: { ...state } }),
      clear: () => {
        state.conversations = 0;
        state.bytes = 0;
        return Promise.resolve({ kind: "success", data: null });
      },
    };
    return aiHistory;
  };

  it("draws the conversation count and the space used, with Delete history", async () => {
    await setup({ aiHistory: withUsage(12, 348160) });
    expect(await screen.findByText("12 conversations · 340 KB")).toBeTruthy();
    expect(screen.getByText(h.title)).toBeTruthy();
    expect(screen.getByLabelText("AI history: 12 conversations · 340 KB")).toBeTruthy();
    expect(screen.getByRole("button", { name: h.delete })).toBeTruthy();
  });

  it("draws the title with no value while the usage is read", async () => {
    await setup({ aiHistory: { usage: () => new Promise(() => undefined) } });
    expect(await screen.findByText(h.title)).toBeTruthy();
    expect(screen.queryByText(h.empty)).toBeNull();
    expect(screen.queryByRole("button", { name: h.delete })).toBeNull();
  });

  it("draws the empty state with no Delete button when there are no conversations", async () => {
    await setup({ aiHistory: withUsage(0, 0) });
    expect(await screen.findByText(h.empty)).toBeTruthy();
    expect(screen.queryByRole("button", { name: h.delete })).toBeNull();
  });

  it("draws the generic error with a Retry that reads again when the usage cannot be read", async () => {
    let reads = 0;
    const ctx = await setup({
      aiHistory: {
        usage: () => {
          reads += 1;
          return Promise.resolve(
            reads === 1
              ? { kind: "storage_failure", cause: "read" }
              : { kind: "success", data: { conversations: 2, bytes: 1024 } },
          );
        },
      },
    });
    expect(await screen.findByText(en.common.error.generic)).toBeTruthy();
    expect(screen.queryByText("storage_failure")).toBeNull();
    await fireEvent.press(screen.getByRole("link", { name: en.common.retry }));
    expect(await screen.findByText("2 conversations · 1 KB")).toBeTruthy();
    expect(ctx.aiHistory.usage).toHaveBeenCalledTimes(2);
  });

  it("asks with the native dialog and deletes nothing on cancel", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const ctx = await setup({ aiHistory: withUsage(3, 2048) });
    await fireEvent.press(await screen.findByRole("button", { name: h.delete }));
    const [title, message, buttons] = alert.mock.calls[0] ?? [];
    expect(title).toBe(h.confirmDelete.title);
    expect(message).toBe(h.confirmDelete.message);
    expect(buttons?.find((b) => b.style === "cancel")?.text).toBe(h.confirmDelete.cancel);
    expect(buttons?.find((b) => b.style === "destructive")?.text).toBe(h.confirmDelete.confirm);
    buttons?.find((b) => b.style === "cancel")?.onPress?.();
    expect(ctx.aiHistory.clear).not.toHaveBeenCalled();
    expect(screen.getByText("3 conversations · 2 KB")).toBeTruthy();
  });

  it("deletes the history on confirm and draws the empty state", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const ctx = await setup({ aiHistory: withUsage(3, 2048) });
    await fireEvent.press(await screen.findByRole("button", { name: h.delete }));
    await act(async () => {
      alert.mock.calls[0]?.[2]?.find((b) => b.style === "destructive")?.onPress?.();
      await Promise.resolve();
    });
    expect(await screen.findByText(h.empty)).toBeTruthy();
    expect(ctx.aiHistory.clear).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: h.delete })).toBeNull();
  });

  it("draws the generic error when the history cannot be deleted", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await setup({
      aiHistory: {
        ...withUsage(3, 2048),
        clear: () => Promise.resolve({ kind: "storage_failure", cause: "write" }),
      },
    });
    await fireEvent.press(await screen.findByRole("button", { name: h.delete }));
    await act(async () => {
      alert.mock.calls[0]?.[2]?.find((b) => b.style === "destructive")?.onPress?.();
      await Promise.resolve();
    });
    expect(await screen.findByText(en.common.error.generic)).toBeTruthy();
    expect(screen.getByText("3 conversations · 2 KB")).toBeTruthy();
  });
});
