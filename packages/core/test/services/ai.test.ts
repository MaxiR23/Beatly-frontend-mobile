// packages/core/test/services/ai.test.ts
//
// Tests for the ai service.
//
// Tested:
// - resolveTracks posts the artist and title of each track and returns the found songs in order with not_found
// - found [] with a not_found count is a success, not an error
// - rate_limited and upstream_error are api failures (never thrown)
// - Fails with a timeout, network or schema outcome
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
