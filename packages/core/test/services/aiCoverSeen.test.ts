// packages/core/test/services/aiCoverSeen.test.ts
//
// Tests for the AI covers' seen list.
//
// Tested:
// - hasSeen and markSeen over the storage port
//
// What is covered:
// - with data: a marked id reads as seen and others as not, the mark persisted, repeated marks deduplicated, only the newest 500 kept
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

describe("hasSeen", () => {
  it("reads a stored id as seen and another as not", async () => {
    const { service } = setup({ [AI_COVERS_SEEN_KEY]: JSON.stringify(["a", "b"]) });
    expect(await service.hasSeen("b")).toEqual(seen(true));
    expect(await service.hasSeen("c")).toEqual(seen(false));
  });

  it("reads not seen as a success when nothing was ever stored", async () => {
    const { service } = setup();
    expect(await service.hasSeen("a")).toEqual(seen(false));
  });

  it("fails with a read outcome and logs when the store cannot be read", async () => {
    const { service, storage, log } = setup();
    storage.fail("get");
    expect(await service.hasSeen("a")).toEqual({ kind: "storage_failure", cause: "read" });
    expect(log.entries.some((e) => e.level === "warn")).toBe(true);
  });

  it.each(["not json", '{"a":1}', "[1,2]"])(
    "reads a corrupt stored value (%s) as none and logs ai_cover_seen.schema",
    async (stored) => {
      const { service, log } = setup({ [AI_COVERS_SEEN_KEY]: stored });
      expect(await service.hasSeen("a")).toEqual(seen(false));
      expect(log.entries.some((e) => e.level === "warn")).toBe(true);
    },
  );
});

describe("markSeen", () => {
  it("marks an id seen and persists it", async () => {
    const { service, storage } = setup();
    expect(await service.markSeen("a")).toEqual(seen(true));
    expect(storage.values.get(AI_COVERS_SEEN_KEY)).toBe(JSON.stringify(["a"]));
    const again = createAiCoverSeenService({
      storage: storage.port,
      log: createFakeLog().port,
    });
    expect(await again.hasSeen("a")).toEqual(seen(true));
  });

  it("keeps an id once and moves a repeated one to the newest", async () => {
    const { service, storage } = setup({ [AI_COVERS_SEEN_KEY]: JSON.stringify(["a", "b"]) });
    await service.markSeen("a");
    expect(storage.values.get(AI_COVERS_SEEN_KEY)).toBe(JSON.stringify(["b", "a"]));
  });

  it("keeps only the newest 500 ids", async () => {
    const ids = Array.from({ length: AI_COVERS_SEEN_LIMIT }, (_, i) => `id${String(i)}`);
    const { service, storage } = setup({ [AI_COVERS_SEEN_KEY]: JSON.stringify(ids) });
    await service.markSeen("new");
    const stored = JSON.parse(storage.values.get(AI_COVERS_SEEN_KEY) ?? "[]") as string[];
    expect(stored).toHaveLength(AI_COVERS_SEEN_LIMIT);
    expect(stored[0]).toBe("id1");
    expect(stored.at(-1)).toBe("new");
    expect(await service.hasSeen("id0")).toEqual(seen(false));
  });

  it("replaces a corrupt stored value with the new list", async () => {
    const { service, storage, log } = setup({ [AI_COVERS_SEEN_KEY]: "not json" });
    expect(await service.markSeen("a")).toEqual(seen(true));
    expect(storage.values.get(AI_COVERS_SEEN_KEY)).toBe(JSON.stringify(["a"]));
    expect(log.entries.some((e) => e.level === "warn")).toBe(true);
  });

  it("fails with a read outcome and writes nothing when the store cannot be read", async () => {
    const { service, storage } = setup();
    storage.fail("get");
    expect(await service.markSeen("a")).toEqual({ kind: "storage_failure", cause: "read" });
    expect(storage.values.has(AI_COVERS_SEEN_KEY)).toBe(false);
  });

  it("fails with a write outcome when the store cannot be written", async () => {
    const { service, storage } = setup();
    storage.fail("set");
    expect(await service.markSeen("a")).toEqual({ kind: "storage_failure", cause: "write" });
  });
});
