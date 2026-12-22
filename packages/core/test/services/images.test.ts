// packages/core/test/services/images.test.ts
//
// Tests for the images service.
//
// Tested:
// - getColors posts the urls and returns ready, pending and unavailable in the order sent
//
// What is covered:
// - with data, every image unavailable (the expected empty), api failure (rate_limited), transport failure (timeout, network, schema, a ready without color included)
// - Not applicable: cursor and invalid_cursor, because the route is not paginated
//
// Run with: pnpm --filter @beatly/core test -- images
//
// SEE: packages/core/src/services/images.ts

import { afterEach, describe, expect, it, vi } from "vitest";

import { createHttpClient, DEFAULT_TIMEOUT_MS } from "../../src/http/client.ts";
import { createImagesService } from "../../src/services/images.ts";
import { createFakeAuth } from "../fakes/auth.ts";
import { createFakeHttp, never, type Handler } from "../fakes/http.ts";
import { createFakeLog } from "../fakes/log.ts";

const BASE_URL = "test://api";

function setup(handler: Handler) {
  const http = createFakeHttp({ "POST /images/colors": handler }, BASE_URL);
  const client = createHttpClient({
    http: http.port,
    auth: createFakeAuth().port,
    log: createFakeLog().port,
    baseUrl: BASE_URL,
  });
  return { service: createImagesService(client), http };
}

const ok = (colors: unknown[]) => ({
  headers: { "cache-control": "no-store" },
  body: { ok: true, data: { colors } },
});

afterEach(() => {
  vi.useRealTimers();
});

describe("getColors", () => {
  it("posts the urls and returns ready, pending and unavailable in order", async () => {
    const colors = [
      { url: "a", color: "#3a5f9c", status: "ready" },
      { url: "b", color: null, status: "pending" },
      { url: "c", color: null, status: "unavailable" },
    ];
    const { service, http } = setup(() => ok(colors));
    expect(await service.getColors(["a", "b", "c"])).toEqual({
      kind: "success",
      maxAgeSeconds: 0,
      data: { colors },
    });
    expect(http.requests[0]?.method).toBe("POST");
    expect(http.requests[0]?.url).toBe("test://api/images/colors");
    expect(JSON.parse(http.requests[0]?.body ?? "")).toEqual({ images: ["a", "b", "c"] });
  });

  it("returns every image unavailable as a success", async () => {
    const colors = [{ url: "a", color: null, status: "unavailable" }];
    const { service } = setup(() => ok(colors));
    expect(await service.getColors(["a"])).toMatchObject({ kind: "success", data: { colors } });
  });

  it("surfaces rate_limited as an api failure", async () => {
    const { service } = setup(() => ({ status: 429, body: { ok: false, reason: "rate_limited" } }));
    expect(await service.getColors(["a"])).toMatchObject({
      kind: "api_failure",
      reason: "rate_limited",
    });
  });

  it("fails with a timeout, network or schema outcome", async () => {
    vi.useFakeTimers();
    const slow = setup(() => never());
    const pending = slow.service.getColors(["a"]);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS);
    expect(await pending).toMatchObject({ kind: "transport_failure", cause: "timeout" });

    const down = setup(() => Promise.reject(new Error("offline")));
    expect(await down.service.getColors(["a"])).toMatchObject({
      kind: "transport_failure",
      cause: "network",
    });

    const bad = setup(() => ok([{ url: "a", color: null, status: "ready" }]));
    expect(await bad.service.getColors(["a"])).toMatchObject({
      kind: "transport_failure",
      cause: "schema",
    });
  });
});
