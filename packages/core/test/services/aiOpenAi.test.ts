// packages/core/test/services/aiOpenAi.test.ts
//
// Tests for the ChatGPT client of the AI provider interface.
//
// Tested:
// - createOpenAiClient.listModels, generate and isTextModel over a fake http port and a fake log
//
// What is covered:
// - with data: only the text model ids of a 200, each named by its id, the order kept
// - expected empty: a 200 with an empty data array lists none
// - 401 and 403 are invalid; 500, 429, a network error and a timeout are could not verify
// - a 200 whose body is not JSON or fails the schema lists none and logs by event name only
// - the request: GET on the fixed URL with accept and a bearer authorization header
// - isTextModel over a table of ids
// - the key never appears in an outcome or a log entry
// - generate: the output_text of a valid reply, a refusal item, an incomplete status or details, 401 and 403 as key rejected, 500, a network error, a timeout and another shape as failed; the request body (strict schema, store false, no temperature, the one instructions) and the no-leak assertion
// - Not applicable: ok:false reasons, because the endpoint has no envelope and the body of an error is never read
//
// Run with: pnpm --filter @beatly/core test -- aiOpenAi
//
// SEE: packages/core/src/services/aiOpenAi.ts

import { afterEach, describe, expect, it, vi } from "vitest";

import { AI_SYSTEM_INSTRUCTIONS } from "../../src/services/aiInstructions.ts";
import {
  OPENAI_RESPONSES_URL,
  OPENAI_KEYS_PAGE_URL,
  OPENAI_MODELS_URL,
  OPENAI_RECOMMENDED_MODEL,
  createOpenAiClient,
  isTextModel,
} from "../../src/services/aiOpenAi.ts";
import { createFakeHttp, never, type Handler } from "../fakes/http.ts";
import { createFakeLog } from "../fakes/log.ts";

const KEY = "sk-FAKE-not-a-real-key-0000";

function setup(handler: Handler, timeoutMs?: number) {
  const http = createFakeHttp({ "GET /v1/models": handler }, "https://api.openai.com");
  const log = createFakeLog();
  const client = createOpenAiClient({
    http: http.port,
    log: log.port,
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
  });
  return { http, log, client };
}

const answer =
  (status: number, body: unknown = { data: [] }): Handler =>
  () => ({ status, body });

afterEach(() => {
  vi.useRealTimers();
});

describe("aiOpenAi.listModels", () => {
  it("lists only the text models of a 200, named by their id, in the order returned", async () => {
    const { client } = setup(
      answer(200, {
        object: "list",
        data: [
          { id: "gpt-6.2-sol", object: "model" },
          { id: "text-embedding-9" },
          { id: "gpt-6.3-astra" },
          { id: "gpt-realtime-6" },
          { id: "whisper-2" },
        ],
      }),
    );
    expect(await client.listModels(KEY)).toEqual({
      kind: "valid",
      models: [
        { id: "gpt-6.2-sol", name: "gpt-6.2-sol" },
        { id: "gpt-6.3-astra", name: "gpt-6.3-astra" },
      ],
    });
  });

  it("lists none when the 200 has an empty data array", async () => {
    const { client } = setup(answer(200));
    expect(await client.listModels(KEY)).toEqual({ kind: "valid", models: [] });
  });

  it.each([401, 403])("is invalid on %i", async (status) => {
    const { client } = setup(answer(status));
    expect(await client.listModels(KEY)).toEqual({ kind: "invalid" });
  });

  it.each([500, 503, 429, 404])("could not verify on %i", async (status) => {
    const { client } = setup(answer(status));
    expect(await client.listModels(KEY)).toEqual({ kind: "could_not_verify" });
  });

  it("could not verify on a network error", async () => {
    const { client, log } = setup(() => {
      throw new Error(`offline ${KEY}`);
    });
    expect(await client.listModels(KEY)).toEqual({ kind: "could_not_verify" });
    expect(log.entries.some((e) => e.message === "ai_openai.verify_network")).toBe(true);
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
    ["another shape", { data: [{ nope: 1 }] }],
  ])("lists none and logs by event name when a 200 body is %s", async (_name, body) => {
    const { client, log } = setup(answer(200, body));
    expect(await client.listModels(KEY)).toEqual({ kind: "valid", models: [] });
    expect(log.entries.map((e) => e.message)).toContain("ai_openai.models_schema");
  });

  it("sends GET to the fixed URL with accept and a bearer authorization header", async () => {
    const { client, http } = setup(answer(200));
    await client.listModels(KEY);
    expect(http.requests).toHaveLength(1);
    expect(http.requests[0]?.url).toBe(OPENAI_MODELS_URL);
    expect(http.requests[0]?.method).toBe("GET");
    expect(http.requests[0]?.headers).toEqual({
      accept: "application/json",
      authorization: `Bearer ${KEY}`,
    });
  });

  it("exposes the constants of ADR 039", () => {
    const { client } = setup(answer(200));
    expect(client).toMatchObject({
      id: "openai",
      keysPageUrl: OPENAI_KEYS_PAGE_URL,
      recommendedModel: OPENAI_RECOMMENDED_MODEL,
    });
    expect(OPENAI_KEYS_PAGE_URL).toBe("https://platform.openai.com/settings/organization/api-keys");
    expect(OPENAI_RECOMMENDED_MODEL).toBe("gpt-6.3-astra");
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

describe("aiOpenAi.isTextModel", () => {
  it.each([
    ["gpt-6.3-astra", true],
    ["gpt-6-luna", true],
    ["gpt-6-audio-preview", false],
    ["gpt-realtime-6", false],
    ["gpt-image-3", false],
    ["gpt-6-tts", false],
    ["gpt-6-transcribe", false],
    ["gpt-6-search-preview", false],
    ["text-embedding-9", false],
    ["omni-moderation-latest", false],
    ["whisper-2", false],
  ])("%s is a text model: %s", (id, expected) => {
    expect(isTextModel(id)).toBe(expected);
  });
});

describe("aiOpenAi.generate", () => {
  const REPLY = JSON.stringify({ type: "answer", text: "Secret song text", title: null });
  const request = {
    key: KEY,
    model: "gpt-6.3-astra",
    system: AI_SYSTEM_INSTRUCTIONS,
    turns: [
      { role: "user" as const, text: "Tell me about jazz" },
      { role: "assistant" as const, text: '{"type":"answer","text":"ok"}' },
      { role: "user" as const, text: "And blues?" },
    ],
    maxOutputTokens: 4096,
  };
  function generating(handler: Handler, timeoutMs?: number) {
    const http = createFakeHttp({ "POST /v1/responses": handler }, "https://api.openai.com");
    const log = createFakeLog();
    const client = createOpenAiClient({
      http: http.port,
      log: log.port,
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    });
    return { http, log, client };
  }
  const reply =
    (body: unknown, status = 200): Handler =>
    () => ({ status, body });
  const message = (item: Record<string, unknown>) => ({
    type: "message",
    content: [item],
  });
  const VALID = { status: "completed", output: [message({ type: "output_text", text: REPLY })] };

  it("returns the output_text of the message items of a valid reply", async () => {
    const { client } = generating(
      reply({
        status: "completed",
        output: [{ type: "reasoning" }, message({ type: "output_text", text: REPLY })],
      }),
    );
    expect(await client.generate(request)).toEqual({ kind: "text", text: REPLY });
  });

  it("sends the strict format, store false, the one instructions, no temperature and the key in a bearer header", async () => {
    const { client, http } = generating(reply(VALID));
    await client.generate(request);
    const sent = http.requests[0];
    expect(sent?.method).toBe("POST");
    expect(sent?.url).toBe(OPENAI_RESPONSES_URL);
    expect(sent?.headers).toEqual({
      authorization: `Bearer ${KEY}`,
      "content-type": "application/json",
    });
    const body = JSON.parse(sent?.body ?? "{}") as Record<string, unknown>;
    expect(body).toMatchObject({
      model: "gpt-6.3-astra",
      instructions: AI_SYSTEM_INSTRUCTIONS,
      input: [
        { role: "user", content: "Tell me about jazz" },
        { role: "assistant", content: '{"type":"answer","text":"ok"}' },
        { role: "user", content: "And blues?" },
      ],
      max_output_tokens: 4096,
      store: false,
      text: { format: { type: "json_schema", name: "beatly_reply", strict: true } },
    });
    expect(body).not.toHaveProperty("temperature");
    expect(sent?.body).toContain('"anyOf"');
    expect(sent?.url).not.toContain(KEY);
  });

  it("is a refusal on a refusal content item", async () => {
    const { client } = generating(
      reply({ status: "completed", output: [message({ type: "refusal", refusal: "no" })] }),
    );
    expect(await client.generate(request)).toEqual({ kind: "refusal" });
  });

  it.each([
    ["an incomplete status", { status: "incomplete", output: VALID.output }],
    [
      "incomplete details",
      {
        status: "completed",
        incomplete_details: { reason: "max_output_tokens" },
        output: VALID.output,
      },
    ],
    ["no text", { status: "completed", output: [] }],
  ])("is incomplete on %s", async (_name, body) => {
    const { client } = generating(reply(body));
    expect(await client.generate(request)).toEqual({ kind: "incomplete" });
  });

  it.each([401, 403])("is key_rejected on %i", async (status) => {
    const { client, log } = generating(reply({ error: "x" }, status));
    expect(await client.generate(request)).toEqual({ kind: "key_rejected" });
    expect(log.entries).toContainEqual({
      level: "info",
      message: "ai_openai.generate_rejected",
      fields: { status },
    });
  });

  it.each([500, 429, 503])("failed with the status cause on %i", async (status) => {
    const { client } = generating(reply({}, status));
    expect(await client.generate(request)).toEqual({ kind: "failed", cause: "status" });
  });

  it("failed with the network cause when the network is down", async () => {
    const { client } = generating(() => {
      throw new Error(`offline ${KEY}`);
    });
    expect(await client.generate(request)).toEqual({ kind: "failed", cause: "network" });
  });

  it("failed with the timeout cause, aborting the request", async () => {
    vi.useFakeTimers();
    const { client, http } = generating(() => never(), 1000);
    const pending = client.generate(request);
    await vi.advanceTimersByTimeAsync(1001);
    expect(await pending).toEqual({ kind: "failed", cause: "timeout" });
    expect(http.requests[0]?.signal.aborted).toBe(true);
  });

  it.each([
    ["not JSON", "not json"],
    ["another shape", { output: "nope" }],
  ])("failed with the schema cause on a body that is %s", async (_name, body) => {
    const { client, log } = generating(reply(body));
    expect(await client.generate(request)).toEqual({ kind: "failed", cause: "schema" });
    expect(log.entries.map((e) => e.message)).toContain("ai_openai.generate_schema");
  });

  it("never puts the key, the prompt or the reply in an outcome or a log entry", async () => {
    for (const handler of [
      reply(VALID),
      reply({}, 401),
      reply({}, 500),
      reply("not json"),
      () => {
        throw new Error(`boom ${KEY} Tell me about jazz`);
      },
    ]) {
      const { client, log } = generating(handler);
      const outcome = await client.generate(request);
      const seen =
        JSON.stringify(log.entries) + (outcome.kind === "text" ? "" : JSON.stringify(outcome));
      for (const secret of [KEY, "Tell me about jazz", "Secret song text"]) {
        expect(seen).not.toContain(secret);
      }
    }
  });
});
