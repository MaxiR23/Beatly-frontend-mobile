// packages/core/test/services/aiClaude.test.ts
//
// Tests for the Claude client of the AI provider interface.
//
// Tested:
// - createClaudeClient.listModels and generate over a fake http port and a fake log
//
// What is covered:
// - with data: the models of a 200 with display names, retired ones dropped and the order kept
// - expected empty: a 200 with an empty data array lists none
// - 401 and 403 are invalid; 500, 429, a network error and a timeout are could not verify
// - a 200 whose body is not JSON or fails the schema lists none and logs by event name only
// - the request: GET on the fixed URL with accept, x-api-key and anthropic-version, and no authorization header
// - the key never appears in an outcome or a log entry
// - generate: the text of a valid reply, a refusal, an incomplete answer, 401 and 403 as key rejected, 500, a network error, a timeout and another shape as failed; the request body (schema, store, no temperature, the one system instructions) and the no-leak assertion
// - Not applicable: ok:false reasons, because the endpoint has no envelope and the body of an error is never read
//
// Run with: pnpm --filter @beatly/core test -- aiClaude
//
// SEE: packages/core/src/services/aiClaude.ts

import { afterEach, describe, expect, it, vi } from "vitest";

import { AI_SYSTEM_INSTRUCTIONS } from "../../src/services/aiInstructions.ts";
import {
  ANTHROPIC_VERSION,
  CLAUDE_MESSAGES_URL,
  CLAUDE_KEYS_PAGE_URL,
  CLAUDE_MODELS_URL,
  CLAUDE_RECOMMENDED_MODEL,
  createClaudeClient,
} from "../../src/services/aiClaude.ts";
import { createFakeHttp, never, type Handler } from "../fakes/http.ts";
import { createFakeLog } from "../fakes/log.ts";

const KEY = "sk-ant-FAKE-not-a-real-key-0000";

function setup(handler: Handler, timeoutMs?: number) {
  const http = createFakeHttp({ "GET /v1/models": handler }, "https://api.anthropic.com");
  const log = createFakeLog();
  const client = createClaudeClient({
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

describe("aiClaude.listModels", () => {
  it("lists the models of a 200 by display name, drops the retired ones and keeps the order", async () => {
    const { client } = setup(
      answer(200, {
        data: [
          { id: "claude-haiku-5-5", display_name: "Claude Haiku 5.5", lifecycle: "active" },
          { id: "claude-old", display_name: "Claude Old", lifecycle: "retired" },
          { id: "claude-sonnet-5-5", display_name: "Claude Sonnet 5.5", lifecycle: "deprecated" },
          { id: "claude-bare" },
        ],
      }),
    );
    expect(await client.listModels(KEY)).toEqual({
      kind: "valid",
      models: [
        { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
        { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
        { id: "claude-bare", name: "claude-bare" },
      ],
    });
  });

  it("lists none when the 200 has an empty data array", async () => {
    const { client } = setup(answer(200));
    expect(await client.listModels(KEY)).toEqual({ kind: "valid", models: [] });
  });

  it.each([401, 403])("is invalid on %i", async (status) => {
    const { client, log } = setup(answer(status));
    expect(await client.listModels(KEY)).toEqual({ kind: "invalid" });
    expect(log.entries).toContainEqual({
      level: "info",
      message: "ai_claude.invalid",
      fields: { status },
    });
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
    expect(log.entries.some((e) => e.message === "ai_claude.verify_network")).toBe(true);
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
    ["another shape", { data: "nope" }],
  ])("lists none and logs by event name when a 200 body is %s", async (_name, body) => {
    const { client, log } = setup(answer(200, body));
    expect(await client.listModels(KEY)).toEqual({ kind: "valid", models: [] });
    expect(log.entries.map((e) => e.message)).toContain("ai_claude.models_schema");
    expect(JSON.stringify(log.entries)).not.toContain("nope");
  });

  it("sends GET to the fixed URL with accept, x-api-key and anthropic-version, and no authorization header", async () => {
    const { client, http } = setup(answer(200));
    await client.listModels(KEY);
    expect(http.requests).toHaveLength(1);
    const request = http.requests[0];
    expect(request?.url).toBe(CLAUDE_MODELS_URL);
    expect(request?.method).toBe("GET");
    expect(request?.headers).toEqual({
      accept: "application/json",
      "x-api-key": KEY,
      "anthropic-version": ANTHROPIC_VERSION,
    });
  });

  it("exposes the constants of ADR 039", () => {
    const { client } = setup(answer(200));
    expect(CLAUDE_MODELS_URL).toBe("https://api.anthropic.com/v1/models?limit=1000");
    expect(ANTHROPIC_VERSION).toBe("2026-10-21");
    expect(client).toMatchObject({
      id: "claude",
      keysPageUrl: CLAUDE_KEYS_PAGE_URL,
      recommendedModel: CLAUDE_RECOMMENDED_MODEL,
    });
    expect(CLAUDE_KEYS_PAGE_URL).toBe("https://platform.claude.com/keys/api-keys");
    expect(CLAUDE_RECOMMENDED_MODEL).toBe("claude-sonnet-5-5");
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

describe("aiClaude.generate", () => {
  const REPLY = JSON.stringify({ type: "answer", text: "Secret song text", title: null });
  const request = {
    key: KEY,
    model: "claude-sonnet-5-5",
    system: AI_SYSTEM_INSTRUCTIONS,
    turns: [{ role: "user" as const, text: "Tell me about jazz" }],
    maxOutputTokens: 4096,
  };
  function generating(handler: Handler, timeoutMs?: number) {
    const http = createFakeHttp({ "POST /v1/messages": handler }, "https://api.anthropic.com");
    const log = createFakeLog();
    const client = createClaudeClient({
      http: http.port,
      log: log.port,
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    });
    return { http, log, client };
  }
  const message =
    (body: unknown, status = 200): Handler =>
    () => ({ status, body });

  it("returns the text of the text blocks of a valid reply", async () => {
    const { client } = generating(
      message({
        content: [
          { type: "thinking", text: "ignored" },
          { type: "text", text: REPLY },
        ],
        stop_reason: "end_turn",
      }),
    );
    expect(await client.generate(request)).toEqual({ kind: "text", text: REPLY });
  });

  it("sends the one format, the one system instructions, no temperature and the key in a header", async () => {
    const { client, http } = generating(message({ content: [{ type: "text", text: REPLY }] }));
    await client.generate(request);
    const sent = http.requests[0];
    expect(sent?.method).toBe("POST");
    expect(sent?.url).toBe(CLAUDE_MESSAGES_URL);
    expect(sent?.headers).toEqual({
      "content-type": "application/json",
      "x-api-key": KEY,
      "anthropic-version": ANTHROPIC_VERSION,
    });
    const body = JSON.parse(sent?.body ?? "{}") as Record<string, unknown>;
    expect(body).toMatchObject({
      model: "claude-sonnet-5-5",
      max_tokens: 4096,
      system: AI_SYSTEM_INSTRUCTIONS,
      messages: [{ role: "user", content: "Tell me about jazz" }],
      output_config: { format: { type: "json_schema" } },
    });
    expect(body).not.toHaveProperty("temperature");
    expect(sent?.body).toContain('"anyOf"');
    expect(sent?.url).not.toContain(KEY);
  });

  it("is a refusal on stop_reason refusal", async () => {
    const { client } = generating(message({ content: [], stop_reason: "refusal" }));
    expect(await client.generate(request)).toEqual({ kind: "refusal" });
  });

  it.each(["max_tokens", "model_context_window_exceeded"])(
    "is incomplete on %s",
    async (reason) => {
      const { client } = generating(
        message({ content: [{ type: "text", text: "{" }], stop_reason: reason }),
      );
      expect(await client.generate(request)).toEqual({ kind: "incomplete" });
    },
  );

  it("is incomplete when there is no text block", async () => {
    const { client } = generating(message({ content: [] }));
    expect(await client.generate(request)).toEqual({ kind: "incomplete" });
  });

  it.each([401, 403])("is key_rejected on %i", async (status) => {
    const { client, log } = generating(message({ error: "x" }, status));
    expect(await client.generate(request)).toEqual({ kind: "key_rejected" });
    expect(log.entries).toContainEqual({
      level: "info",
      message: "ai_claude.generate_rejected",
      fields: { status },
    });
  });

  it.each([500, 429, 529])("failed with the status cause on %i", async (status) => {
    const { client } = generating(message({}, status));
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
    ["another shape", { content: "nope" }],
  ])("failed with the schema cause on a body that is %s", async (_name, body) => {
    const { client, log } = generating(message(body));
    expect(await client.generate(request)).toEqual({ kind: "failed", cause: "schema" });
    expect(log.entries.map((e) => e.message)).toContain("ai_claude.generate_schema");
  });

  it("never puts the key, the prompt or the reply in an outcome or a log entry", async () => {
    for (const handler of [
      message({ content: [{ type: "text", text: REPLY }] }),
      message({}, 401),
      message({}, 500),
      message("not json"),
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
