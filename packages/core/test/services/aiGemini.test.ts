// packages/core/test/services/aiGemini.test.ts
//
// Tests for the Gemini client of the AI provider interface.
//
// Tested:
// - createGeminiClient.listModels over a fake http port and a fake log
//
// What is covered:
// - with data: the models that generate content, without the models/ prefix and named by their display name
// - expected empty: a 200 with no models key, or an empty one, lists none
// - 401 and 403 are invalid; 400, 500, 429, a network error and a timeout are could not verify
// - a 200 whose body is not JSON or fails the schema lists none and logs by event name only
// - the request: GET on the fixed URL with the key in x-goog-api-key and never in the URL
// - the key never appears in an outcome or a log entry
// - Not applicable: ok:false reasons, because the endpoint has no envelope and the body of an error is never read
//
// Run with: pnpm --filter @beatly/core test -- aiGemini
//
// SEE: packages/core/src/services/aiGemini.ts

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  GEMINI_KEYS_PAGE_URL,
  GEMINI_MODELS_URL,
  GEMINI_RECOMMENDED_MODEL,
  createGeminiClient,
} from "../../src/services/aiGemini.ts";
import { createFakeHttp, never, type Handler } from "../fakes/http.ts";
import { createFakeLog } from "../fakes/log.ts";

const KEY = "FAKE-not-a-real-gemini-key-0000";

function setup(handler: Handler, timeoutMs?: number) {
  const http = createFakeHttp(
    { "GET /v1beta/models": handler },
    "https://generativelanguage.googleapis.com",
  );
  const log = createFakeLog();
  const client = createGeminiClient({
    http: http.port,
    log: log.port,
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
  });
  return { http, log, client };
}

const answer =
  (status: number, body: unknown = { models: [] }): Handler =>
  () => ({
    status,
    body,
  });

afterEach(() => {
  vi.useRealTimers();
});

describe("aiGemini.listModels", () => {
  it("keeps the models that generate content, strips models/ and names them by display name", async () => {
    const { client } = setup(
      answer(200, {
        models: [
          {
            name: "models/gemini-4-hydrogen",
            displayName: "Gemini 4 Hydrogen",
            supportedGenerationMethods: ["generateContent", "countTokens"],
          },
          { name: "models/embedding-9", supportedGenerationMethods: ["embedContent"] },
          { name: "models/gemini-live", supportedGenerationMethods: ["bidiGenerateContent"] },
          { name: "models/no-methods" },
          { name: "gemini-bare", supportedGenerationMethods: ["generateContent"] },
        ],
      }),
    );
    expect(await client.listModels(KEY)).toEqual({
      kind: "valid",
      models: [
        { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
        { id: "gemini-bare", name: "gemini-bare" },
      ],
    });
  });

  it.each([
    ["an absent models key", {}],
    ["an empty models array", { models: [] }],
  ])("lists none for %s", async (_name, body) => {
    const { client } = setup(answer(200, body));
    expect(await client.listModels(KEY)).toEqual({ kind: "valid", models: [] });
  });

  it.each([401, 403])("is invalid on %i", async (status) => {
    const { client } = setup(answer(status));
    expect(await client.listModels(KEY)).toEqual({ kind: "invalid" });
  });

  it.each([400, 500, 503, 429])("could not verify on %i", async (status) => {
    const { client } = setup(answer(status));
    expect(await client.listModels(KEY)).toEqual({ kind: "could_not_verify" });
  });

  it("could not verify on a network error", async () => {
    const { client, log } = setup(() => {
      throw new Error(`offline ${KEY}`);
    });
    expect(await client.listModels(KEY)).toEqual({ kind: "could_not_verify" });
    expect(log.entries.some((e) => e.message === "ai_gemini.verify_network")).toBe(true);
  });

  it("could not verify, aborting the request, when the AI does not answer before the timeout", async () => {
    vi.useFakeTimers();
    const { client, http } = setup(() => never(), 1000);
    const pending = client.listModels(KEY);
    await vi.advanceTimersByTimeAsync(1001);
    expect(await pending).toEqual({ kind: "could_not_verify" });
    expect(http.requests[0]?.signal.aborted).toBe(true);
  });

  it.each([
    ["not JSON", "not json"],
    ["another shape", { models: "nope" }],
  ])("lists none and logs by event name when a 200 body is %s", async (_name, body) => {
    const { client, log } = setup(answer(200, body));
    expect(await client.listModels(KEY)).toEqual({ kind: "valid", models: [] });
    expect(log.entries.map((e) => e.message)).toContain("ai_gemini.models_schema");
  });

  it("sends the key in x-goog-api-key and never in the URL", async () => {
    const { client, http } = setup(answer(200));
    await client.listModels(KEY);
    expect(http.requests).toHaveLength(1);
    const request = http.requests[0];
    expect(request?.url).toBe(GEMINI_MODELS_URL);
    expect(request?.url).not.toContain("key=");
    expect(request?.url).not.toContain(KEY);
    expect(request?.method).toBe("GET");
    expect(request?.headers).toEqual({ accept: "application/json", "x-goog-api-key": KEY });
  });

  it("exposes the constants of ADR 039", () => {
    const { client } = setup(answer(200));
    expect(GEMINI_MODELS_URL).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
    );
    expect(client).toMatchObject({
      id: "gemini",
      keysPageUrl: GEMINI_KEYS_PAGE_URL,
      recommendedModel: GEMINI_RECOMMENDED_MODEL,
    });
    expect(GEMINI_KEYS_PAGE_URL).toBe("https://aistudio.google.com/apikey");
    expect(GEMINI_RECOMMENDED_MODEL).toBe("gemini-4-hydrogen");
  });

  it("never puts the key in an outcome or a log entry", async () => {
    for (const handler of [
      answer(200),
      answer(401),
      answer(500),
      () => {
        throw new Error(`boom ${KEY}`);
      },
    ]) {
      const { client, log } = setup(handler);
      const outcome = await client.listModels(KEY);
      expect(JSON.stringify(outcome)).not.toContain(KEY);
      expect(JSON.stringify(log.entries)).not.toContain(KEY);
    }
  });
});
