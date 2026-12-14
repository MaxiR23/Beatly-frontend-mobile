// packages/core/test/services/aiKey.test.ts
//
// Tests for the AI key service.
//
// Tested:
// - createAiKeyService over a fake http port, a fake key store and a fake log
//
// What is covered:
// - status: a stored key as active with only its last four characters, nothing stored as a success, a read failure, never a cached read
// - save: a 200 saves and reports active, 401 and 403 are invalid, any other status, a network error and a timeout are could_not_verify, none of them saving; a blank key is invalid without a request; the key is trimmed; a previous key stays until a new one is accepted; a write failure
// - remove: the key is gone, nothing to remove, a write failure
// - the request: the fixed models URL, the key and version headers, no authorization header
// - the key never appears in an outcome or a log entry, and nothing ever rejects
// - Not applicable: ok:false reasons, a body that fails a schema and the cursor case, because the endpoint has no envelope, the body is never read and nothing is paginated
//
// Run with: pnpm --filter @beatly/core test -- aiKey
//
// SEE: packages/core/src/services/aiKey.ts

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CLAUDE_API_VERSION,
  CLAUDE_KEYS_PAGE_URL,
  CLAUDE_MODELS_URL,
  createAiKeyService,
} from "../../src/services/aiKey.ts";
import { createFakeAiKeyStore } from "../fakes/aiKeyStore.ts";
import { createFakeHttp, never, type FakeResponse, type Handler } from "../fakes/http.ts";
import { createFakeLog } from "../fakes/log.ts";

const KEY = "sk-ant-FAKE-not-a-real-key-0000";
const OTHER = "sk-ant-FAKE-not-a-real-key-1111";
const NEXT = "sk-ant-FAKE-not-a-real-key-2222";

function setup(handler: Handler, initial: string | null = null, timeoutMs?: number) {
  const http = createFakeHttp({ "GET /v1/models": handler }, "https://api.anthropic.com");
  const store = createFakeAiKeyStore(initial);
  const log = createFakeLog();
  const service = createAiKeyService({
    http: http.port,
    store: store.port,
    log: log.port,
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
  });
  return { http, store, log, service };
}

const answer =
  (status: number): Handler =>
  (): FakeResponse => ({ status, body: { data: [] } });

afterEach(() => {
  vi.useRealTimers();
});

describe("aiKey.status", () => {
  it("reports a stored key as active with only its last four characters", async () => {
    const { service } = setup(answer(200), KEY);
    expect(await service.status()).toEqual({
      kind: "success",
      data: { kind: "active", lastFour: "0000" },
    });
  });

  it("reports no key, as a success, when the store is empty or holds an empty string", async () => {
    expect(await setup(answer(200)).service.status()).toEqual({
      kind: "success",
      data: { kind: "none" },
    });
    expect(await setup(answer(200), "").service.status()).toEqual({
      kind: "success",
      data: { kind: "none" },
    });
  });

  it("returns a read storage failure, without the key or the error, when the store cannot be read", async () => {
    const { service, store, log } = setup(answer(200), KEY);
    store.fail("read");
    const outcome = await service.status();
    expect(outcome).toEqual({ kind: "storage_failure", cause: "read" });
    expect(JSON.stringify(log.entries)).not.toContain(KEY);
    expect(log.entries).toContainEqual({
      level: "warn",
      message: "ai_key.read",
      fields: undefined,
    });
  });

  it("reads the store on every call, never a cached copy", async () => {
    const { service, store } = setup(answer(200), KEY);
    await service.status();
    store.value = OTHER;
    expect(await service.status()).toEqual({
      kind: "success",
      data: { kind: "active", lastFour: "1111" },
    });
  });
});

describe("aiKey.save", () => {
  it("saves the key and reports it active when the provider answers 200", async () => {
    const { service, store } = setup(answer(200));
    expect(await service.save(KEY)).toEqual({
      kind: "saved",
      data: { kind: "active", lastFour: "0000" },
    });
    expect(store.value).toBe(KEY);
  });

  it("sends GET to the fixed models URL with x-api-key and anthropic-version, and no authorization header", async () => {
    const { service, http } = setup(answer(200));
    await service.save(KEY);
    expect(http.requests).toHaveLength(1);
    const request = http.requests[0];
    expect(request?.url).toBe(CLAUDE_MODELS_URL);
    expect(request?.method).toBe("GET");
    expect(request?.headers).toEqual({
      accept: "application/json",
      "x-api-key": KEY,
      "anthropic-version": CLAUDE_API_VERSION,
    });
  });

  it("reports a 200 whose body is not JSON as valid: the body is not read", async () => {
    const { service, store } = setup(() => ({ status: 200, body: "not json" }));
    expect((await service.save(KEY)).kind).toBe("saved");
    expect(store.value).toBe(KEY);
  });

  it("reports an empty or blank key as invalid without a request", async () => {
    const { service, http, store } = setup(answer(200));
    expect(await service.save("")).toEqual({ kind: "invalid" });
    expect(await service.save("   \n")).toEqual({ kind: "invalid" });
    expect(http.requests).toHaveLength(0);
    expect(store.value).toBeNull();
  });

  it.each([401, 403])(
    "reports invalid and saves nothing when the provider answers %i",
    async (status) => {
      const { service, store } = setup(answer(status));
      expect(await service.save(KEY)).toEqual({ kind: "invalid" });
      expect(store.value).toBeNull();
    },
  );

  it.each([500, 503, 429, 404])(
    "reports could_not_verify and saves nothing when the provider answers %i",
    async (status) => {
      const { service, store } = setup(answer(status));
      expect(await service.save(KEY)).toEqual({ kind: "could_not_verify" });
      expect(store.value).toBeNull();
    },
  );

  it("reports could_not_verify and saves nothing on a network error", async () => {
    const { service, store, log } = setup(() => {
      throw new Error("offline");
    });
    expect(await service.save(KEY)).toEqual({ kind: "could_not_verify" });
    expect(store.value).toBeNull();
    expect(log.entries.some((e) => e.message === "ai_key.verify_network")).toBe(true);
  });

  it("reports could_not_verify and saves nothing when the provider does not answer before the timeout", async () => {
    vi.useFakeTimers();
    const { service, store, http } = setup(() => never(), null, 1000);
    const pending = service.save(KEY);
    await vi.advanceTimersByTimeAsync(1001);
    expect(await pending).toEqual({ kind: "could_not_verify" });
    expect(store.value).toBeNull();
    expect(http.requests[0]?.signal.aborted).toBe(true);
  });

  it("trims a pasted key before verifying and saving it", async () => {
    const { service, http, store } = setup(answer(200));
    await service.save(`  ${KEY}\n`);
    expect(http.requests[0]?.headers["x-api-key"]).toBe(KEY);
    expect(store.value).toBe(KEY);
  });

  it("keeps the previous key when a new one is invalid or cannot be verified", async () => {
    const invalid = setup(answer(401), KEY);
    await invalid.service.save(OTHER);
    expect(invalid.store.value).toBe(KEY);
    const unverified = setup(answer(503), KEY);
    await unverified.service.save(OTHER);
    expect(unverified.store.value).toBe(KEY);
  });

  it("replaces the previous key when a new one is valid", async () => {
    const { service, store } = setup(answer(200), KEY);
    expect(await service.save(NEXT)).toEqual({
      kind: "saved",
      data: { kind: "active", lastFour: "2222" },
    });
    expect(store.value).toBe(NEXT);
  });

  it("returns a write storage failure when the verified key cannot be stored", async () => {
    const { service, store } = setup(answer(200));
    store.fail("write");
    expect(await service.save(KEY)).toEqual({ kind: "storage_failure", cause: "write" });
    expect(store.value).toBeNull();
  });
});

describe("aiKey.remove", () => {
  it("removes the stored key and reports no key", async () => {
    const { service, store } = setup(answer(200), KEY);
    expect(await service.remove()).toEqual({ kind: "success", data: { kind: "none" } });
    expect(store.value).toBeNull();
  });

  it("reports no key when there was nothing to remove", async () => {
    const { service } = setup(answer(200));
    expect(await service.remove()).toEqual({ kind: "success", data: { kind: "none" } });
  });

  it("returns a write storage failure when the store cannot remove the key", async () => {
    const { service, store } = setup(answer(200), KEY);
    store.fail("remove");
    expect(await service.remove()).toEqual({ kind: "storage_failure", cause: "write" });
    expect(store.value).toBe(KEY);
  });
});

describe("aiKey.provider", () => {
  it("exposes Claude and the console's keys page as constants", () => {
    const { service } = setup(answer(200));
    expect(service.provider).toEqual({ id: "claude", keysPageUrl: CLAUDE_KEYS_PAGE_URL });
    expect(CLAUDE_KEYS_PAGE_URL).toBe("https://console.anthropic.com/settings/keys");
    expect(CLAUDE_MODELS_URL.startsWith("https://api.anthropic.com/")).toBe(true);
  });
});

describe("aiKey key hygiene", () => {
  const cases: [string, () => ReturnType<typeof setup>][] = [
    ["200", () => setup(answer(200))],
    ["401", () => setup(answer(401))],
    ["403", () => setup(answer(403))],
    ["500", () => setup(answer(500))],
    [
      "network",
      () =>
        setup(() => {
          throw new Error(`boom ${KEY}`);
        }),
    ],
    [
      "write failure",
      () => {
        const s = setup(answer(200));
        s.store.fail("write");
        return s;
      },
    ],
  ];

  it.each(cases)(
    "never puts the key in an outcome or a log entry, whatever the provider answers (%s)",
    async (_name, build) => {
      const { service, log } = build();
      const outcome = await service.save(KEY);
      const shown =
        outcome.kind === "saved" ? { ...outcome, data: outcome.data.lastFour } : outcome;
      expect(JSON.stringify(shown)).not.toContain(KEY);
      expect(JSON.stringify(log.entries)).not.toContain(KEY);
    },
  );

  it("never puts the key in a log entry when the provider does not answer", async () => {
    vi.useFakeTimers();
    const { service, log } = setup(() => never(), null, 1000);
    const pending = service.save(KEY);
    await vi.advanceTimersByTimeAsync(1001);
    await pending;
    expect(JSON.stringify(log.entries)).not.toContain(KEY);
  });

  it("never rejects, even when the port and the store throw errors that carry the key", async () => {
    const { service, store, log } = setup(() => {
      throw new Error(`boom ${KEY}`);
    }, KEY);
    await expect(service.save(OTHER)).resolves.toEqual({ kind: "could_not_verify" });
    store.fail("read");
    store.fail("remove");
    await expect(service.status()).resolves.toEqual({ kind: "storage_failure", cause: "read" });
    await expect(service.remove()).resolves.toEqual({ kind: "storage_failure", cause: "write" });
    expect(JSON.stringify(log.entries)).not.toContain(KEY);
  });
});
