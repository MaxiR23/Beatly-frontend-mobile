// packages/core/test/services/aiKey.test.ts
//
// Tests for the AI key service: the chosen AI, its key and its model.
//
// Tested:
// - createAiKeyService over a fake http port that answers per AI host, a fake key store, a fake storage and a fake log
//
// What is covered:
// - status: a stored key as active with only its last four characters, its AI and its model; nothing stored as none for Claude; a raw key from issue 180 as a Claude key; a key of an AI that is not the chosen one as none; a read failure on either store; never a cached read
// - choose: another AI removes the key from the secure store, then stores the AI with no model; the same AI changes nothing; no key just switches; a removal failure changes nothing; a selection write failure after the removal leaves no key
// - save: a 200 saves the record of the chosen AI and its recommended model, the secure store holding only the record and storage only the choice; a blank key is invalid without a request; 401 and 403 invalid; other statuses, a network error and a timeout could not verify, none saving; the key is trimmed; a previous key stays until a new one is accepted; a write failure; each AI is asked on its own host
// - models: the record's AI models with the chosen and recommended ids; no key; an empty list is a success; invalid; could not verify on a network error and a timeout; a key is never sent to an AI other than its record's
// - chooseModel: stores the model keeping the AI; a storage failure
// - remove: the key is gone and the chosen AI stays, nothing to remove, a write failure
// - keysPageUrl per AI
// - the key never appears in an outcome or a log entry, and nothing ever rejects
// - Not applicable: ok:false reasons and the cursor case, because the AIs' endpoints have no envelope and the first page of models is the only one read
//
// Run with: pnpm --filter @beatly/core test -- aiKey
//
// SEE: packages/core/src/services/aiKey.ts

import { afterEach, describe, expect, it, vi } from "vitest";

import { AI_SELECTION_KEY, createAiKeyService } from "../../src/services/aiKey.ts";
import { CLAUDE_KEYS_PAGE_URL } from "../../src/services/aiClaude.ts";
import { GEMINI_KEYS_PAGE_URL } from "../../src/services/aiGemini.ts";
import { OPENAI_KEYS_PAGE_URL } from "../../src/services/aiOpenAi.ts";
import { AI_PROVIDERS } from "../../src/services/aiProvider.ts";
import type { HttpPort, HttpRequest } from "../../src/ports/http.ts";
import { createFakeAiKeyStore } from "../fakes/aiKeyStore.ts";
import { createFakeLog } from "../fakes/log.ts";
import { createFakeStorage } from "../fakes/storage.ts";

const KEY = "sk-ant-FAKE-not-a-real-key-0000";
const OTHER = "sk-ant-FAKE-not-a-real-key-1111";
const NEXT = "sk-ant-FAKE-not-a-real-key-2222";
const OPENAI_KEY = "sk-FAKE-not-a-real-key-0000";
const GEMINI_KEY = "FAKE-not-a-real-gemini-key-0000";

const record = (provider: string, key: string) => JSON.stringify({ v: 1, provider, key });
const selection = (
  provider: string,
  model: { id: string; name: string } | null = null,
  recommendedId: string | null = null,
) => JSON.stringify({ provider, model, recommendedId });

const CLAUDE_BODY = {
  data: [
    { id: "claude-haiku-5-5", display_name: "Claude Haiku 5.5", lifecycle: "active" },
    { id: "claude-sonnet-5-5", display_name: "Claude Sonnet 5.5", lifecycle: "active" },
  ],
};
const OPENAI_BODY = { data: [{ id: "gpt-6.2-sol" }, { id: "gpt-6.3-astra" }] };
const GEMINI_BODY = {
  models: [
    {
      name: "models/gemini-4-carbon",
      displayName: "Gemini 4 Carbon",
      supportedGenerationMethods: ["generateContent"],
    },
  ],
};

type Behavior = { status: number; body: unknown } | "network" | "never";

interface World {
  claude: Behavior;
  openai: Behavior;
  gemini: Behavior;
}

function setup(
  options: {
    world?: Partial<World>;
    record?: string | null;
    selected?: string | null;
    timeoutMs?: number;
  } = {},
) {
  const world: World = {
    claude: { status: 200, body: CLAUDE_BODY },
    openai: { status: 200, body: OPENAI_BODY },
    gemini: { status: 200, body: GEMINI_BODY },
    ...options.world,
  };
  const requests: HttpRequest[] = [];
  const http: HttpPort = {
    async send(request) {
      requests.push(request);
      const host = new URL(request.url).host;
      const behavior =
        host === "api.anthropic.com"
          ? world.claude
          : host === "api.openai.com"
            ? world.openai
            : world.gemini;
      if (behavior === "network") throw new Error(`offline ${request.headers["x-api-key"] ?? ""}`);
      if (behavior === "never") return new Promise<never>(() => undefined);
      await Promise.resolve();
      return { status: behavior.status, headers: {}, body: JSON.stringify(behavior.body) };
    },
  };
  const store = createFakeAiKeyStore(options.record ?? null);
  const storage = createFakeStorage(
    options.selected !== undefined && options.selected !== null
      ? { [AI_SELECTION_KEY]: options.selected }
      : {},
  );
  const log = createFakeLog();
  const service = createAiKeyService({
    http,
    store: store.port,
    storage: storage.port,
    log: log.port,
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
  });
  return { requests, store, storage, log, service, world };
}

const status = (value: unknown) => ({ kind: "success", data: value });

afterEach(() => {
  vi.useRealTimers();
});

describe("aiKey.status", () => {
  it("reports a stored key as active with only its last four characters, its AI and its model", async () => {
    const model = { id: "gpt-6.3-astra", name: "gpt-6.3-astra" };
    const { service } = setup({
      record: record("openai", OPENAI_KEY),
      selected: selection("openai", model, model.id),
    });
    expect(await service.status()).toEqual(
      status({ kind: "active", provider: "openai", lastFour: "0000", model, recommended: true }),
    );
  });

  it("reports a chosen model that is not the recommended one as not recommended", async () => {
    const model = { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" };
    const { service } = setup({
      record: record("claude", KEY),
      selected: selection("claude", model, "claude-sonnet-5-5"),
    });
    expect(await service.status()).toEqual(
      status({ kind: "active", provider: "claude", lastFour: "0000", model, recommended: false }),
    );
  });

  it("reports none for Claude, as a success, when nothing is stored or the key is empty", async () => {
    expect(await setup().service.status()).toEqual(status({ kind: "none", provider: "claude" }));
    expect(await setup({ record: "" }).service.status()).toEqual(
      status({ kind: "none", provider: "claude" }),
    );
  });

  it("reads a raw key stored by issue 180 as a Claude key using the recommended model", async () => {
    const { service, storage } = setup({ record: KEY });
    expect(await service.status()).toEqual(
      status({
        kind: "active",
        provider: "claude",
        lastFour: "0000",
        model: { id: "claude-sonnet-5-5", name: "claude-sonnet-5-5" },
        recommended: true,
      }),
    );
    expect(storage.values.has(AI_SELECTION_KEY)).toBe(false);
  });

  it("reads a record of an unknown AI or with an empty key as none", async () => {
    expect(await setup({ record: record("mystery", KEY) }).service.status()).toEqual(
      status({ kind: "none", provider: "claude" }),
    );
    expect(await setup({ record: record("claude", "") }).service.status()).toEqual(
      status({ kind: "none", provider: "claude" }),
    );
  });

  it("reports none for the chosen AI when the stored key belongs to another one", async () => {
    const { service } = setup({
      record: record("openai", OPENAI_KEY),
      selected: selection("claude"),
    });
    expect(await service.status()).toEqual(status({ kind: "none", provider: "claude" }));
  });

  it("reads a corrupt selection as nothing stored and logs by event name", async () => {
    const { service, log } = setup({ record: record("gemini", GEMINI_KEY), selected: "{not json" });
    expect(await service.status()).toEqual(
      status({
        kind: "active",
        provider: "gemini",
        lastFour: "0000",
        model: { id: "gemini-4-hydrogen", name: "gemini-4-hydrogen" },
        recommended: true,
      }),
    );
    expect(log.entries.map((e) => e.message)).toContain("ai_key.selection_schema");
    expect(JSON.stringify(log.entries)).not.toContain("not json");
  });

  it("returns a read storage failure, without the key or the error, when either store cannot be read", async () => {
    const secure = setup({ record: record("claude", KEY) });
    secure.store.fail("read");
    expect(await secure.service.status()).toEqual({ kind: "storage_failure", cause: "read" });
    expect(JSON.stringify(secure.log.entries)).not.toContain(KEY);
    expect(secure.log.entries).toContainEqual({
      level: "warn",
      message: "ai_key.read",
      fields: undefined,
    });
    const plain = setup({ record: record("claude", KEY) });
    plain.storage.fail("get");
    expect(await plain.service.status()).toEqual({ kind: "storage_failure", cause: "read" });
  });

  it("reads the stores on every call, never a cached copy", async () => {
    const { service, store } = setup({ record: record("claude", KEY) });
    await service.status();
    store.value = record("claude", OTHER);
    expect(await service.status()).toMatchObject({ data: { lastFour: "1111" } });
  });
});

describe("aiKey.choose", () => {
  it("removes the key from the secure store, then stores the AI with no model", async () => {
    const { service, store, storage } = setup({
      record: record("claude", KEY),
      selected: selection("claude", { id: "claude-sonnet-5-5", name: "S" }, "claude-sonnet-5-5"),
    });
    expect(await service.choose("openai")).toEqual(status({ kind: "none", provider: "openai" }));
    expect(store.value).toBeNull();
    expect(JSON.parse(storage.values.get(AI_SELECTION_KEY) ?? "")).toEqual({
      provider: "openai",
      model: null,
      recommendedId: null,
    });
    expect(await service.status()).toEqual(status({ kind: "none", provider: "openai" }));
  });

  it("changes nothing when the AI is already the chosen one", async () => {
    const { service, store, storage } = setup({
      record: record("claude", KEY),
      selected: selection("claude"),
    });
    const before = storage.values.get(AI_SELECTION_KEY);
    expect(await service.choose("claude")).toMatchObject({
      kind: "success",
      data: { kind: "active", provider: "claude" },
    });
    expect(store.value).toBe(record("claude", KEY));
    expect(storage.values.get(AI_SELECTION_KEY)).toBe(before);
  });

  it("only switches when there is no key", async () => {
    const { service, store, storage } = setup();
    expect(await service.choose("gemini")).toEqual(status({ kind: "none", provider: "gemini" }));
    expect(store.value).toBeNull();
    expect(storage.values.get(AI_SELECTION_KEY)).toBe(selection("gemini"));
  });

  it("changes nothing and reports a write failure when the key cannot be removed", async () => {
    const { service, store, storage, log } = setup({
      record: record("claude", KEY),
      selected: selection("claude"),
    });
    store.fail("remove");
    expect(await service.choose("openai")).toEqual({ kind: "storage_failure", cause: "write" });
    expect(store.value).toBe(record("claude", KEY));
    expect(storage.values.get(AI_SELECTION_KEY)).toBe(selection("claude"));
    expect(JSON.stringify(log.entries)).not.toContain(KEY);
  });

  it("leaves no key when the choice cannot be written after the removal", async () => {
    const { service, store, storage } = setup({
      record: record("claude", KEY),
      selected: selection("claude"),
    });
    storage.fail("set");
    expect(await service.choose("openai")).toEqual({ kind: "storage_failure", cause: "write" });
    expect(store.value).toBeNull();
    expect(await service.status()).toEqual(status({ kind: "none", provider: "claude" }));
  });

  it("returns a read failure when the stores cannot be read", async () => {
    const { service, store } = setup();
    store.fail("read");
    expect(await service.choose("openai")).toEqual({ kind: "storage_failure", cause: "read" });
  });
});

describe("aiKey.save", () => {
  it("saves the record of the chosen AI and its recommended model when the AI answers 200", async () => {
    const { service, store, storage } = setup();
    expect(await service.save(KEY)).toEqual({
      kind: "saved",
      data: {
        kind: "active",
        provider: "claude",
        lastFour: "0000",
        model: { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
        recommended: true,
      },
    });
    expect(JSON.parse(store.value ?? "")).toEqual({ v: 1, provider: "claude", key: KEY });
    expect(JSON.parse(storage.values.get(AI_SELECTION_KEY) ?? "")).toEqual({
      provider: "claude",
      model: { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
      recommendedId: "claude-sonnet-5-5",
    });
    expect([...storage.values.keys()]).toEqual([AI_SELECTION_KEY]);
    expect([...storage.values.values()].join()).not.toContain(KEY);
  });

  it("falls back to the first model when the recommended one is not in the list", async () => {
    const { service } = setup({ selected: selection("gemini") });
    expect(await service.save(GEMINI_KEY)).toMatchObject({
      kind: "saved",
      data: { provider: "gemini", model: { id: "gemini-4-carbon", name: "Gemini 4 Carbon" } },
    });
  });

  it("uses the recommended constant as its own name when the list is empty or unreadable", async () => {
    const empty = setup({ world: { claude: { status: 200, body: { data: [] } } } });
    expect(await empty.service.save(KEY)).toMatchObject({
      kind: "saved",
      data: { model: { id: "claude-sonnet-5-5", name: "claude-sonnet-5-5" }, recommended: true },
    });
    const broken = setup({ world: { claude: { status: 200, body: "nope" } } });
    expect(await broken.service.save(KEY)).toMatchObject({ kind: "saved" });
    expect(broken.store.value).not.toBeNull();
  });

  it.each([
    ["claude", "https://api.anthropic.com/v1/models?limit=1000", KEY],
    ["openai", "https://api.openai.com/v1/models", OPENAI_KEY],
    ["gemini", "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", GEMINI_KEY],
  ] as const)("asks %s on its own URL with the key", async (provider, url, key) => {
    const { service, requests } = setup({ selected: selection(provider) });
    await service.save(key);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe(url);
    expect(JSON.stringify(requests[0]?.headers)).toContain(key);
  });

  it("reports an empty or blank key as invalid without a request", async () => {
    const { service, requests, store } = setup();
    expect(await service.save("")).toEqual({ kind: "invalid" });
    expect(await service.save("   \n")).toEqual({ kind: "invalid" });
    expect(requests).toHaveLength(0);
    expect(store.value).toBeNull();
  });

  it.each([401, 403])("reports invalid and saves nothing when the AI answers %i", async (code) => {
    const { service, store, storage } = setup({ world: { claude: { status: code, body: {} } } });
    expect(await service.save(KEY)).toEqual({ kind: "invalid" });
    expect(store.value).toBeNull();
    expect(storage.values.size).toBe(0);
  });

  it.each([500, 503, 429, 404])(
    "reports could_not_verify and saves nothing when the AI answers %i",
    async (code) => {
      const { service, store, storage } = setup({ world: { claude: { status: code, body: {} } } });
      expect(await service.save(KEY)).toEqual({ kind: "could_not_verify" });
      expect(store.value).toBeNull();
      expect(storage.values.size).toBe(0);
    },
  );

  it("reports could_not_verify and saves nothing on a network error", async () => {
    const { service, store, log } = setup({ world: { claude: "network" } });
    expect(await service.save(KEY)).toEqual({ kind: "could_not_verify" });
    expect(store.value).toBeNull();
    expect(log.entries.some((e) => e.message === "ai_claude.verify_network")).toBe(true);
  });

  it("reports could_not_verify and saves nothing when the AI does not answer before the timeout", async () => {
    vi.useFakeTimers();
    const { service, store, requests } = setup({ world: { claude: "never" }, timeoutMs: 1000 });
    const pending = service.save(KEY);
    await vi.advanceTimersByTimeAsync(1001);
    expect(await pending).toEqual({ kind: "could_not_verify" });
    expect(store.value).toBeNull();
    expect(requests[0]?.signal.aborted).toBe(true);
  });

  it("trims a pasted key before verifying and saving it", async () => {
    const { service, requests, store } = setup();
    await service.save(`  ${KEY}\n`);
    expect(requests[0]?.headers["x-api-key"]).toBe(KEY);
    expect(JSON.parse(store.value ?? "")).toMatchObject({ key: KEY });
  });

  it("keeps the previous key when a new one is invalid or cannot be verified", async () => {
    for (const code of [401, 503]) {
      const { service, store } = setup({
        record: record("claude", KEY),
        selected: selection("claude"),
        world: { claude: { status: code, body: {} } },
      });
      await service.save(OTHER);
      expect(store.value).toBe(record("claude", KEY));
    }
  });

  it("replaces the previous key when a new one is valid", async () => {
    const { service, store } = setup({ record: record("claude", KEY) });
    expect(await service.save(NEXT)).toMatchObject({ kind: "saved", data: { lastFour: "2222" } });
    expect(JSON.parse(store.value ?? "")).toMatchObject({ key: NEXT });
  });

  it("returns a write storage failure when the verified key or the choice cannot be stored", async () => {
    const secure = setup();
    secure.store.fail("write");
    expect(await secure.service.save(KEY)).toEqual({ kind: "storage_failure", cause: "write" });
    expect(secure.store.value).toBeNull();
    const plain = setup();
    plain.storage.fail("set");
    expect(await plain.service.save(KEY)).toEqual({ kind: "storage_failure", cause: "write" });
  });

  it("returns a read failure without a request when the stores cannot be read", async () => {
    const { service, store, requests } = setup();
    store.fail("read");
    expect(await service.save(KEY)).toEqual({ kind: "storage_failure", cause: "read" });
    expect(requests).toHaveLength(0);
  });
});

describe("aiKey.models", () => {
  it("lists the models of the record's AI, the recommended first, with the chosen and recommended ids", async () => {
    const { service, requests } = setup({
      record: record("claude", KEY),
      selected: selection(
        "claude",
        { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
        "claude-sonnet-5-5",
      ),
    });
    expect(await service.models()).toEqual({
      kind: "success",
      data: {
        models: [
          { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
          { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
        ],
        recommendedId: "claude-sonnet-5-5",
        chosenId: "claude-haiku-5-5",
      },
    });
    expect(requests).toHaveLength(1);
  });

  it("checks the recommended model as the chosen one before a model is stored", async () => {
    const { service } = setup({
      record: record("openai", OPENAI_KEY),
      selected: selection("openai"),
    });
    expect(await service.models()).toMatchObject({
      kind: "success",
      data: { recommendedId: "gpt-6.3-astra", chosenId: "gpt-6.3-astra" },
    });
    const raw = setup({ record: KEY });
    expect(await raw.service.models()).toMatchObject({
      kind: "success",
      data: { recommendedId: "claude-sonnet-5-5", chosenId: "claude-sonnet-5-5" },
    });
  });

  it("answers no_key with nothing stored, without a request", async () => {
    const { service, requests } = setup();
    expect(await service.models()).toEqual({ kind: "no_key" });
    expect(requests).toHaveLength(0);
  });

  it("is a success with an empty list when the key enables no model", async () => {
    const { service } = setup({
      record: record("claude", KEY),
      world: { claude: { status: 200, body: { data: [] } } },
    });
    expect(await service.models()).toEqual({
      kind: "success",
      data: { models: [], recommendedId: "claude-sonnet-5-5", chosenId: "claude-sonnet-5-5" },
    });
  });

  it("never sends a key to an AI other than its record's", async () => {
    const { service, requests } = setup({
      record: record("openai", OPENAI_KEY),
      selected: selection("claude"),
    });
    expect(await service.models()).toEqual({ kind: "no_key" });
    expect(await service.status()).toEqual(status({ kind: "none", provider: "claude" }));
    expect(requests).toHaveLength(0);
  });

  it("is invalid when the AI stopped accepting the key", async () => {
    const { service } = setup({
      record: record("claude", KEY),
      world: { claude: { status: 401, body: {} } },
    });
    expect(await service.models()).toEqual({ kind: "invalid" });
  });

  it("could not verify on a 5xx, a network error and a timeout", async () => {
    const five = setup({
      record: record("claude", KEY),
      world: { claude: { status: 500, body: {} } },
    });
    expect(await five.service.models()).toEqual({ kind: "could_not_verify" });
    const network = setup({ record: record("claude", KEY), world: { claude: "network" } });
    expect(await network.service.models()).toEqual({ kind: "could_not_verify" });
    vi.useFakeTimers();
    const slow = setup({
      record: record("claude", KEY),
      world: { claude: "never" },
      timeoutMs: 1000,
    });
    const pending = slow.service.models();
    await vi.advanceTimersByTimeAsync(1001);
    expect(await pending).toEqual({ kind: "could_not_verify" });
  });

  it("reads the key right before each request", async () => {
    const { service, store, requests } = setup({ record: record("claude", KEY) });
    await service.models();
    store.value = record("claude", NEXT);
    await service.models();
    expect(requests.map((r) => r.headers["x-api-key"])).toEqual([KEY, NEXT]);
  });

  it("returns a read failure when the store cannot be read", async () => {
    const { service, store } = setup({ record: record("claude", KEY) });
    store.fail("read");
    expect(await service.models()).toEqual({ kind: "storage_failure", cause: "read" });
  });
});

describe("aiKey.chooseModel", () => {
  it("stores the model keeping the AI and the recommended id, and reports the status", async () => {
    const { service, storage } = setup({
      record: record("claude", KEY),
      selected: selection("claude", { id: "claude-sonnet-5-5", name: "S" }, "claude-sonnet-5-5"),
    });
    const model = { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" };
    expect(await service.chooseModel(model)).toEqual(
      status({ kind: "active", provider: "claude", lastFour: "0000", model, recommended: false }),
    );
    expect(JSON.parse(storage.values.get(AI_SELECTION_KEY) ?? "")).toEqual({
      provider: "claude",
      model,
      recommendedId: "claude-sonnet-5-5",
    });
  });

  it("with no prior selection, stores the recommended id so the status labels it", async () => {
    const recommended = { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" };
    const a = setup({ record: KEY });
    expect(await a.service.chooseModel(recommended)).toEqual(
      status({
        kind: "active",
        provider: "claude",
        lastFour: "0000",
        model: recommended,
        recommended: true,
      }),
    );
    const other = { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" };
    const b = setup({ record: KEY });
    expect(await b.service.chooseModel(other)).toEqual(
      status({
        kind: "active",
        provider: "claude",
        lastFour: "0000",
        model: other,
        recommended: false,
      }),
    );
  });

  it("returns a write storage failure when the choice cannot be stored", async () => {
    const { service, storage } = setup({ record: record("claude", KEY) });
    storage.fail("set");
    expect(await service.chooseModel({ id: "x", name: "x" })).toEqual({
      kind: "storage_failure",
      cause: "write",
    });
  });
});

describe("aiKey.remove", () => {
  it("removes the stored key and keeps the chosen AI", async () => {
    const { service, store, storage } = setup({
      record: record("openai", OPENAI_KEY),
      selected: selection("openai"),
    });
    expect(await service.remove()).toEqual(status({ kind: "none", provider: "openai" }));
    expect(store.value).toBeNull();
    expect(storage.values.get(AI_SELECTION_KEY)).toBe(selection("openai"));
  });

  it("reports none when there was nothing to remove", async () => {
    const { service } = setup();
    expect(await service.remove()).toEqual(status({ kind: "none", provider: "claude" }));
  });

  it("returns a write storage failure when the store cannot remove the key", async () => {
    const { service, store } = setup({ record: record("claude", KEY) });
    store.fail("remove");
    expect(await service.remove()).toEqual({ kind: "storage_failure", cause: "write" });
    expect(store.value).toBe(record("claude", KEY));
  });
});

describe("aiKey.keysPageUrl", () => {
  it("gives each AI's page for creating a key", () => {
    const { service } = setup();
    expect(AI_PROVIDERS.map((p) => service.keysPageUrl(p))).toEqual([
      CLAUDE_KEYS_PAGE_URL,
      OPENAI_KEYS_PAGE_URL,
      GEMINI_KEYS_PAGE_URL,
    ]);
  });
});

describe("aiKey key hygiene", () => {
  const cases: [string, () => ReturnType<typeof setup>][] = [
    ["200", () => setup()],
    ["401", () => setup({ world: { claude: { status: 401, body: {} } } })],
    ["500", () => setup({ world: { claude: { status: 500, body: {} } } })],
    ["network", () => setup({ world: { claude: "network" } })],
    [
      "write failure",
      () => {
        const s = setup();
        s.store.fail("write");
        return s;
      },
    ],
  ];

  it.each(cases)(
    "never puts the key in an outcome or a log entry, whatever the AI answers (%s)",
    async (_name, build) => {
      const { service, log } = build();
      const outcome = await service.save(KEY);
      const shown =
        outcome.kind === "saved" ? { ...outcome, data: outcome.data.lastFour } : outcome;
      expect(JSON.stringify(shown)).not.toContain(KEY);
      expect(JSON.stringify(log.entries)).not.toContain(KEY);
    },
  );

  it("never puts the key in the status, the models outcome or a log entry, and keeps it out of storage", async () => {
    const { service, log, storage } = setup({ record: record("claude", KEY) });
    const outcomes = [await service.status(), await service.models()];
    expect(JSON.stringify(outcomes)).not.toContain(KEY);
    expect(JSON.stringify(log.entries)).not.toContain(KEY);
    expect([...storage.values.values()].join()).not.toContain(KEY);
  });

  it("never rejects, even when the port and the stores throw errors that carry the key", async () => {
    const { service, store, storage, log } = setup({
      record: record("claude", KEY),
      world: { claude: "network" },
    });
    await expect(service.save(OTHER)).resolves.toEqual({ kind: "could_not_verify" });
    await expect(service.models()).resolves.toEqual({ kind: "could_not_verify" });
    store.fail("read");
    store.fail("remove");
    storage.fail("set");
    await expect(service.status()).resolves.toEqual({ kind: "storage_failure", cause: "read" });
    await expect(service.choose("gemini")).resolves.toEqual({
      kind: "storage_failure",
      cause: "read",
    });
    await expect(service.chooseModel({ id: "x", name: "x" })).resolves.toEqual({
      kind: "storage_failure",
      cause: "read",
    });
    await expect(service.remove()).resolves.toEqual({ kind: "storage_failure", cause: "write" });
    expect(JSON.stringify(log.entries)).not.toContain(KEY);
  });
});
