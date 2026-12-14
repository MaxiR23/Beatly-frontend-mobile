// packages/core/test/services/ai.test.ts
//
// Tests for the ai service.
//
// Tested:
// - resolveTracks posts the artist and title of each track and returns the found songs in order with not_found
// - found [] with a not_found count is a success, not an error
// - rate_limited and upstream_error are api failures (never thrown)
// - Fails with a timeout, network or schema outcome
// - sendFeedback posts only the contract's fields for a playlist vote and for a session mood, cuts the model to 100 and the texts to 500 code points, omits a blank comment, drops (and logs without it) a prompt with a control character, omits tracks_found above tracks_requested, treats data null as the success, and returns a rate_limited, timeout, network or non-null body as an outcome that is logged without the prompt, the comment or the model and never thrown
//
// What is covered:
// - Happy path, expected empty state, api failure, transport failure
// - Not applicable: cursor and invalid_cursor, because the route is not paginated
//
// Run with: pnpm --filter @beatly/core test -- ai
//
// SEE: packages/core/src/services/ai.ts

import { afterEach, describe, expect, it, vi } from "vitest";

import { hasControlCharacters } from "../../src/domain/ai.ts";
import { createHttpClient, DEFAULT_TIMEOUT_MS } from "../../src/http/client.ts";
import { createAiService } from "../../src/services/ai.ts";
import { createFakeAuth } from "../fakes/auth.ts";
import { createFakeHttp, never, type Handler } from "../fakes/http.ts";
import { tiers } from "../fakes/images.ts";
import { createFakeLog } from "../fakes/log.ts";

const BASE_URL = "test://api";

const song = (n: number) => ({
  track_id: `t${String(n)}`,
  title: `Song ${String(n)}`,
  artists: [{ id: "ar1", name: "Artist" }],
  album: "Album",
  album_id: "al1",
  duration_seconds: 200,
  thumbnail_url: `test://img/t${String(n)}`,
  image: tiers(`t${String(n)}`),
});

const sent = [
  { artist: "Artist", title: "Song 1", extra: "dropped" },
  { artist: "Artist", title: "Song 2" },
];

function setup(handler: Handler) {
  const http = createFakeHttp({ "POST /ai/resolve-tracks": handler }, BASE_URL);
  const client = createHttpClient({
    http: http.port,
    auth: createFakeAuth().port,
    log: createFakeLog().port,
    baseUrl: BASE_URL,
  });
  return { service: createAiService({ client, log: createFakeLog().port }), http };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("resolveTracks", () => {
  it("posts the artist and title of each track and returns found in order with not_found", async () => {
    const { service, http } = setup(() => ({
      headers: { "cache-control": "no-store" },
      body: { ok: true, data: { found: [song(1), song(2)], not_found: 3 } },
    }));
    const outcome = await service.resolveTracks(sent);
    expect(outcome).toEqual({
      kind: "success",
      maxAgeSeconds: 0,
      data: { found: [song(1), song(2)], not_found: 3 },
    });
    expect(http.requests[0]?.method).toBe("POST");
    expect(http.requests[0]?.url).toBe("test://api/ai/resolve-tracks");
    expect(JSON.parse(http.requests[0]?.body ?? "")).toEqual({
      tracks: [
        { artist: "Artist", title: "Song 1" },
        { artist: "Artist", title: "Song 2" },
      ],
    });
  });

  it("found [] with not_found 12 is a success", async () => {
    const { service } = setup(() => ({
      body: { ok: true, data: { found: [], not_found: 12 } },
    }));
    expect(await service.resolveTracks(sent)).toEqual({
      kind: "success",
      maxAgeSeconds: 0,
      data: { found: [], not_found: 12 },
    });
  });

  it("surfaces rate_limited as an api failure", async () => {
    const { service } = setup(() => ({
      status: 429,
      body: { ok: false, reason: "rate_limited" },
    }));
    expect(await service.resolveTracks(sent)).toEqual({
      kind: "api_failure",
      reason: "rate_limited",
    });
  });

  it("surfaces upstream_error as an api failure", async () => {
    const { service } = setup(() => ({
      status: 502,
      body: { ok: false, reason: "upstream_error" },
    }));
    expect(await service.resolveTracks(sent)).toEqual({
      kind: "api_failure",
      reason: "upstream_error",
    });
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setup(never);
    const pending = service.resolveTracks(sent);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setup(() => Promise.reject(new Error("offline")));
    expect(await service.resolveTracks(sent)).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when a found song has no track_id", async () => {
    const broken: Record<string, unknown> = { ...song(1) };
    delete broken.track_id;
    const { service } = setup(() => ({
      body: { ok: true, data: { found: [broken], not_found: 0 } },
    }));
    expect(await service.resolveTracks(sent)).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });

  it("fails with a schema outcome when not_found is not an integer", async () => {
    const { service } = setup(() => ({
      body: { ok: true, data: { found: [], not_found: 1.5 } },
    }));
    expect(await service.resolveTracks(sent)).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });
});

function setupFeedback(handler: Handler) {
  const http = createFakeHttp({ "POST /ai/feedback": handler }, BASE_URL);
  const log = createFakeLog();
  const client = createHttpClient({
    http: http.port,
    auth: createFakeAuth().port,
    log: createFakeLog().port,
    baseUrl: BASE_URL,
  });
  return { service: createAiService({ client, log: log.port }), http, log };
}

const stored = () => ({ headers: { "cache-control": "no-store" }, body: { ok: true, data: null } });
const bodyOf = (http: { requests: { body?: string | undefined }[] }) =>
  JSON.parse(http.requests[0]?.body ?? "") as Record<string, unknown>;

describe("sendFeedback", () => {
  it("posts a playlist feedback with only the contract's fields", async () => {
    const { service, http } = setupFeedback(stored);
    const outcome = await service.sendFeedback({
      kind: "playlist",
      vote: "down",
      reason: "missing_songs",
      provider: "claude",
      model: "claude-sonnet-5-5",
      prompt: "  rap para entrenar  ",
      tracksRequested: 12,
      tracksFound: 9,
      playlistId: "pl1",
    });
    expect(outcome).toEqual({ kind: "success", maxAgeSeconds: 0, data: null });
    expect(http.requests[0]?.url).toBe("test://api/ai/feedback");
    expect(bodyOf(http)).toEqual({
      kind: "playlist",
      vote: "down",
      reason: "missing_songs",
      provider: "claude",
      model: "claude-sonnet-5-5",
      prompt: "rap para entrenar",
      tracks_requested: 12,
      tracks_found: 9,
      playlist_id: "pl1",
    });
  });

  it("omits every optional field that is absent", async () => {
    const { service, http } = setupFeedback(stored);
    await service.sendFeedback({
      kind: "playlist",
      vote: "up",
      provider: "gemini",
      model: "m",
      prompt: undefined,
      tracksRequested: undefined,
      tracksFound: undefined,
      playlistId: undefined,
    });
    expect(bodyOf(http)).toEqual({ kind: "playlist", vote: "up", provider: "gemini", model: "m" });
  });

  it("posts a session feedback with the mood and the comment", async () => {
    const { service, http } = setupFeedback(stored);
    await service.sendFeedback({
      kind: "session",
      mood: "meh",
      comment: "Me gustó\nla idea",
      provider: "openai",
      model: "gpt-x",
    });
    expect(bodyOf(http)).toEqual({
      kind: "session",
      mood: "meh",
      comment: "Me gustó\nla idea",
      provider: "openai",
      model: "gpt-x",
    });
  });

  it("cuts the model to 100 and the prompt and comment to 500 code points", async () => {
    const { service, http } = setupFeedback(stored);
    await service.sendFeedback({
      kind: "session",
      mood: "good",
      comment: "🎵".repeat(600),
      provider: "claude",
      model: "m".repeat(150),
      prompt: "p".repeat(700),
    });
    const body = bodyOf(http);
    expect(Array.from(body.model as string)).toHaveLength(100);
    expect(Array.from(body.prompt as string)).toHaveLength(500);
    expect(Array.from(body.comment as string)).toHaveLength(500);
    expect(body.comment).toBe("🎵".repeat(500));
  });

  it("omits a blank comment and a blank prompt", async () => {
    const { service, http } = setupFeedback(stored);
    await service.sendFeedback({
      kind: "session",
      mood: "bad",
      comment: "   ",
      provider: "claude",
      model: "m",
      prompt: "\n ",
    });
    expect(bodyOf(http)).toEqual({ kind: "session", mood: "bad", provider: "claude", model: "m" });
  });

  it("omits a prompt with a control character and logs text_dropped without it", async () => {
    const { service, http, log } = setupFeedback(stored);
    const outcome = await service.sendFeedback({
      kind: "session",
      mood: "good",
      comment: "bien",
      provider: "claude",
      model: "m",
      prompt: "secret request\u0085",
    });
    expect(outcome.kind).toBe("success");
    expect(bodyOf(http)).toEqual({
      kind: "session",
      mood: "good",
      comment: "bien",
      provider: "claude",
      model: "m",
    });
    expect(log.entries).toEqual([
      { level: "warn", message: "ai_feedback.text_dropped", fields: { field: "prompt" } },
    ]);
    expect(JSON.stringify(log.entries)).not.toContain("secret request");
  });

  it("drops a comment with a control character, keeps one with line breaks and tabs", async () => {
    const { service, http, log } = setupFeedback(stored);
    await service.sendFeedback({
      kind: "session",
      mood: "good",
      comment: "uno\u2028dos",
      provider: "claude",
      model: "m",
    });
    expect(bodyOf(http)).not.toHaveProperty("comment");
    expect(log.entries[0]?.fields).toEqual({ field: "comment" });
    await service.sendFeedback({
      kind: "session",
      mood: "good",
      comment: "uno\n\tdos",
      provider: "claude",
      model: "m",
    });
    expect(JSON.parse(http.requests[1]?.body ?? "")).toHaveProperty("comment", "uno\n\tdos");
  });

  it("omits tracks_found above tracks_requested, and when requested is absent", async () => {
    const { service, http } = setupFeedback(stored);
    await service.sendFeedback({
      kind: "playlist",
      vote: "up",
      provider: "claude",
      model: "m",
      tracksRequested: 10,
      tracksFound: 11,
    });
    expect(bodyOf(http)).toMatchObject({ tracks_requested: 10 });
    expect(bodyOf(http)).not.toHaveProperty("tracks_found");
    await service.sendFeedback({
      kind: "playlist",
      vote: "up",
      provider: "claude",
      model: "m",
      tracksFound: 3,
    });
    expect(JSON.parse(http.requests[1]?.body ?? "")).not.toHaveProperty("tracks_found");
  });

  it("returns rate_limited as an api failure, logs it without the prompt and never throws", async () => {
    const { service, log } = setupFeedback(() => ({
      status: 429,
      body: { ok: false, reason: "rate_limited" },
    }));
    const outcome = await service.sendFeedback({
      kind: "session",
      mood: "good",
      comment: "private comment",
      provider: "claude",
      model: "model-xyz",
      prompt: "private prompt",
    });
    expect(outcome).toEqual({ kind: "api_failure", reason: "rate_limited" });
    expect(log.entries).toEqual([
      {
        level: "warn",
        message: "ai_feedback.dropped",
        fields: { kind: "api_failure", detail: "rate_limited" },
      },
    ]);
    const logged = JSON.stringify(log.entries);
    for (const secret of ["private prompt", "private comment", "model-xyz"]) {
      expect(logged).not.toContain(secret);
    }
  });

  it("returns a timeout as an outcome and logs its cause", async () => {
    vi.useFakeTimers();
    const { service, log } = setupFeedback(never);
    const pending = service.sendFeedback({
      kind: "playlist",
      vote: "up",
      provider: "claude",
      model: "m",
    });
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
    expect(log.entries[0]?.fields).toEqual({ kind: "transport_failure", detail: "timeout" });
  });

  it("returns a network failure as an outcome", async () => {
    const { service } = setupFeedback(() => Promise.reject(new Error("offline")));
    expect(
      await service.sendFeedback({ kind: "playlist", vote: "up", provider: "claude", model: "m" }),
    ).toEqual({ kind: "transport_failure", cause: "network" });
  });

  it("returns a body whose data is not null as a schema outcome", async () => {
    const { service } = setupFeedback(() => ({ body: { ok: true, data: { stored: true } } }));
    expect(
      await service.sendFeedback({ kind: "playlist", vote: "up", provider: "claude", model: "m" }),
    ).toEqual({ kind: "transport_failure", cause: "schema" });
  });
});

describe("hasControlCharacters", () => {
  it("rejects the backend's set: Cc and the two line separators", () => {
    for (const bad of ["a\u0000", "a\u001f", "a\u007f", "a\u0085", "a\u009f", "a ", "a "]) {
      expect(hasControlCharacters(bad)).toBe(true);
    }
  });

  it("accepts accented letters and emoji", () => {
    expect(hasControlCharacters("Beyoncé ñandú 🎵")).toBe(false);
  });

  it("lets an allowed character through but never the others", () => {
    const allowed = new Set(["\n", "\t"]);
    expect(hasControlCharacters("a\nb\tc", allowed)).toBe(false);
    expect(hasControlCharacters("a\u0085", allowed)).toBe(true);
  });
});
