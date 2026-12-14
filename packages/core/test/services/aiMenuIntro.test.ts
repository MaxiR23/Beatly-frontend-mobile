// packages/core/test/services/aiMenuIntro.test.ts
//
// Tests for the track menu's AI option intro flag.
//
// Tested:
// - isSeen and markSeen over the storage port
//
// What is covered:
// - with data: after markSeen the flag reads as seen, stored as "seen", also for a new service over the same store
// - expected empty: nothing stored reads as not seen
// - failures: a read and a write that reject are outcomes with their cause and a log
// - Not applicable: ok:false reasons, because the service does not call the API
//
// Run with: pnpm --filter @beatly/core test -- aiMenuIntro
//
// SEE: packages/core/src/services/aiMenuIntro.ts

import { describe, expect, it } from "vitest";

import { AI_MENU_INTRO_KEY, createAiMenuIntroService } from "../../src/services/aiMenuIntro.ts";
import { createFakeLog } from "../fakes/log.ts";
import { createFakeStorage } from "../fakes/storage.ts";

function setup(initial?: Record<string, string>) {
  const storage = createFakeStorage(initial);
  const log = createFakeLog();
  const service = createAiMenuIntroService({ storage: storage.port, log: log.port });
  return { service, storage, log };
}

describe("isSeen", () => {
  it("reads not seen as a success when nothing was ever stored", async () => {
    const { service } = setup();
    expect(await service.isSeen()).toEqual({ kind: "success", data: false });
  });

  it("reads a stored flag as seen", async () => {
    const { service } = setup({ [AI_MENU_INTRO_KEY]: "seen" });
    expect(await service.isSeen()).toEqual({ kind: "success", data: true });
  });

  it("fails with a read outcome and logs when the store cannot be read", async () => {
    const { service, storage, log } = setup();
    storage.fail("get");
    expect(await service.isSeen()).toEqual({ kind: "storage_failure", cause: "read" });
    expect(log.entries.some((e) => e.level === "warn")).toBe(true);
  });
});

describe("markSeen", () => {
  it("marks the flag and persists it for a later service", async () => {
    const { service, storage } = setup();
    expect(await service.markSeen()).toEqual({ kind: "success", data: true });
    expect(storage.values.get(AI_MENU_INTRO_KEY)).toBe("seen");
    const again = createAiMenuIntroService({ storage: storage.port, log: createFakeLog().port });
    expect(await again.isSeen()).toEqual({ kind: "success", data: true });
  });

  it("fails with a write outcome and logs when the store cannot be written", async () => {
    const { service, storage, log } = setup();
    storage.fail("set");
    expect(await service.markSeen()).toEqual({ kind: "storage_failure", cause: "write" });
    expect(log.entries.some((e) => e.level === "warn")).toBe(true);
    expect(storage.values.has(AI_MENU_INTRO_KEY)).toBe(false);
  });
});
