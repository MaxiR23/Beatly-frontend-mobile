// packages/core/test/services/aiCoverSeen.test.ts
//
// Tests for the AI covers' seen lists, per place.
//
// Tested:
// - hasSeen and markSeen over the storage port
//
// What is covered:
// - with data: a marked id reads as seen in its place and not in the other, the mark persisted in the v2 shape, repeated marks deduplicated, only the newest 500 kept per place
// - migration: a legacy array of ids reads as header seen and card not seen, and the next mark rewrites it as v2 keeping those ids under header
// - expected empty: nothing stored reads as not seen
// - failures: a read and a write that reject are outcomes with their cause and a log; a corrupt value reads as none, is logged as ai_cover_seen.schema and is replaced by the next mark
// - Not applicable: ok:false reasons, because the service does not call the API
//
// Run with: pnpm --filter @beatly/core test -- aiCoverSeen
//
// SEE: packages/core/src/services/aiCoverSeen.ts

import { describe, expect, it } from "vitest";

import {
  AI_COVERS_SEEN_KEY,
  AI_COVERS_SEEN_LIMIT,
  createAiCoverSeenService,
} from "../../src/services/aiCoverSeen.ts";
import { createFakeLog } from "../fakes/log.ts";
import { createFakeStorage } from "../fakes/storage.ts";

function setup(initial?: Record<string, string>) {
  const storage = createFakeStorage(initial);
  const log = createFakeLog();
  const service = createAiCoverSeenService({ storage: storage.port, log: log.port });
  return { service, storage, log };
}

const seen = (data: boolean) => ({ kind: "success", data });
const v2 = (card: string[], header: string[]) => JSON.stringify({ v: 2, card, header });

describe("hasSeen", () => {
  it("reads a stored id as seen and another as not", async () => {
    const { service } = setup({ [AI_COVERS_SEEN_KEY]: v2(["a"], ["a", "b"]) });
    expect(await service.hasSeen("b", "header")).toEqual(seen(true));
    expect(await service.hasSeen("c", "header")).toEqual(seen(false));
    expect(await service.hasSeen("a", "card")).toEqual(seen(true));
    expect(await service.hasSeen("b", "card")).toEqual(seen(false));
  });

  it("reads not seen as a success when nothing was ever stored", async () => {
    const { service } = setup();
    expect(await service.hasSeen("a", "header")).toEqual(seen(false));
  });

  it("fails with a read outcome and logs when the store cannot be read", async () => {
    const { service, storage, log } = setup();
    storage.fail("get");
    expect(await service.hasSeen("a", "header")).toEqual({
      kind: "storage_failure",
      cause: "read",
    });
    expect(log.entries.some((e) => e.level === "warn")).toBe(true);
  });

  it.each(["not json", '{"a":1}', "[1,2]", '{"v":2,"card":[1]}'])(
    "reads a corrupt stored value (%s) as none and logs ai_cover_seen.schema",
    async (stored) => {
      const { service, log } = setup({ [AI_COVERS_SEEN_KEY]: stored });
      expect(await service.hasSeen("a", "header")).toEqual(seen(false));
      expect(log.entries.some((e) => e.level === "warn")).toBe(true);
    },
  );
});

describe("markSeen", () => {
  it("marks an id seen and persists it", async () => {
    const { service, storage } = setup();
    expect(await service.markSeen("a", "header")).toEqual(seen(true));
    expect(storage.values.get(AI_COVERS_SEEN_KEY)).toBe(v2([], ["a"]));
    const again = createAiCoverSeenService({
      storage: storage.port,
      log: createFakeLog().port,
    });
    expect(await again.hasSeen("a", "header")).toEqual(seen(true));
    expect(await again.hasSeen("a", "card")).toEqual(seen(false));
  });

  it("marks a place without touching the other", async () => {
    const { service, storage } = setup({ [AI_COVERS_SEEN_KEY]: v2(["x"], ["y"]) });
    await service.markSeen("a", "card");
    expect(storage.values.get(AI_COVERS_SEEN_KEY)).toBe(v2(["x", "a"], ["y"]));
  });

  it("reads a legacy array as header seen and card not seen", async () => {
    const { service } = setup({ [AI_COVERS_SEEN_KEY]: JSON.stringify(["a", "b"]) });
    expect(await service.hasSeen("a", "header")).toEqual(seen(true));
    expect(await service.hasSeen("a", "card")).toEqual(seen(false));
  });

  it("rewrites a legacy array as v2 on the next mark, keeping its ids under header", async () => {
    const { service, storage } = setup({ [AI_COVERS_SEEN_KEY]: JSON.stringify(["a", "b"]) });
    await service.markSeen("c", "card");
    expect(storage.values.get(AI_COVERS_SEEN_KEY)).toBe(v2(["c"], ["a", "b"]));
  });

  it("keeps an id once and moves a repeated one to the newest", async () => {
    const { service, storage } = setup({ [AI_COVERS_SEEN_KEY]: v2([], ["a", "b"]) });
    await service.markSeen("a", "header");
    expect(storage.values.get(AI_COVERS_SEEN_KEY)).toBe(v2([], ["b", "a"]));
  });

  it("keeps only the newest 500 ids", async () => {
    const ids = Array.from({ length: AI_COVERS_SEEN_LIMIT }, (_, i) => `id${String(i)}`);
    const { service, storage } = setup({ [AI_COVERS_SEEN_KEY]: v2(["c"], ids) });
    await service.markSeen("new", "header");
    const parsed = JSON.parse(storage.values.get(AI_COVERS_SEEN_KEY) ?? "{}") as {
      card: string[];
      header: string[];
    };
    const stored = parsed.header;
    expect(parsed.card).toEqual(["c"]);
    expect(stored).toHaveLength(AI_COVERS_SEEN_LIMIT);
    expect(stored[0]).toBe("id1");
    expect(stored.at(-1)).toBe("new");
    expect(await service.hasSeen("id0", "header")).toEqual(seen(false));
  });

  it("replaces a corrupt stored value with the new list", async () => {
    const { service, storage, log } = setup({ [AI_COVERS_SEEN_KEY]: "not json" });
    expect(await service.markSeen("a", "header")).toEqual(seen(true));
    expect(storage.values.get(AI_COVERS_SEEN_KEY)).toBe(v2([], ["a"]));
    expect(log.entries.some((e) => e.level === "warn")).toBe(true);
  });

  it("fails with a read outcome and writes nothing when the store cannot be read", async () => {
    const { service, storage } = setup();
    storage.fail("get");
    expect(await service.markSeen("a", "header")).toEqual({
      kind: "storage_failure",
      cause: "read",
    });
    expect(storage.values.has(AI_COVERS_SEEN_KEY)).toBe(false);
  });

  it("fails with a write outcome when the store cannot be written", async () => {
    const { service, storage } = setup();
    storage.fail("set");
    expect(await service.markSeen("a", "header")).toEqual({
      kind: "storage_failure",
      cause: "write",
    });
  });
});
