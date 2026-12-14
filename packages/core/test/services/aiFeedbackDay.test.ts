// packages/core/test/services/aiFeedbackDay.test.ts
//
// Tests for the AI session feedback day flag.
//
// Tested:
// - shownToday and markShown over the storage port, with an injected clock
//
// What is covered:
// - with data: after markShown the same local day reads as shown, stored as that day's YYYY-MM-DD, also for a new service over the same store
// - expected empty: nothing stored reads as not shown; the next local day reads as not shown; the day is the local one, not the UTC one
// - failures: a read and a write that reject are outcomes with their cause and a log; a corrupt stored value reads as not shown and logs
// - Not applicable: ok:false reasons, because the service does not call the API
//
// Run with: pnpm --filter @beatly/core test -- aiFeedbackDay
//
// SEE: packages/core/src/services/aiFeedbackDay.ts

import { describe, expect, it } from "vitest";

import {
  AI_FEEDBACK_DAY_KEY,
  createAiFeedbackDayService,
} from "../../src/services/aiFeedbackDay.ts";
import { createFakeLog } from "../fakes/log.ts";
import { createFakeStorage } from "../fakes/storage.ts";

function setup(options: { initial?: Record<string, string>; now?: () => Date } = {}) {
  const storage = createFakeStorage(options.initial);
  const log = createFakeLog();
  const service = createAiFeedbackDayService({
    storage: storage.port,
    log: log.port,
    ...(options.now !== undefined ? { now: options.now } : {}),
  });
  return { service, storage, log };
}

// A local date and time, so the test does not depend on the machine's zone.
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour, 0, 0);

describe("shownToday", () => {
  it("is false with nothing stored", async () => {
    const { service } = setup({ now: () => at(14) });
    expect(await service.shownToday()).toEqual({ kind: "success", data: false });
  });

  it("is true after markShown on the same local day, stored as that day", async () => {
    const { service, storage } = setup({ now: () => at(14, 23) });
    expect(await service.markShown()).toEqual({ kind: "success", data: null });
    expect(storage.values.get(AI_FEEDBACK_DAY_KEY)).toBe("2026-12-14");
    expect(await service.shownToday()).toEqual({ kind: "success", data: true });
    const again = createAiFeedbackDayService({
      storage: storage.port,
      log: createFakeLog().port,
      now: () => at(14, 1),
    });
    expect(await again.shownToday()).toEqual({ kind: "success", data: true });
  });

  it("is false on the next local day", async () => {
    const { service, storage } = setup({ now: () => at(14) });
    await service.markShown();
    const tomorrow = createAiFeedbackDayService({
      storage: storage.port,
      log: createFakeLog().port,
      now: () => at(15, 0),
    });
    expect(await tomorrow.shownToday()).toEqual({ kind: "success", data: false });
  });

  it("reads a corrupt value as not shown and logs it", async () => {
    const { service, log } = setup({
      initial: { [AI_FEEDBACK_DAY_KEY]: "yesterday" },
      now: () => at(14),
    });
    expect(await service.shownToday()).toEqual({ kind: "success", data: false });
    expect(log.entries.some((e) => e.message === "ai_feedback_day.schema")).toBe(true);
  });

  it("fails with a read outcome and logs when the store cannot be read", async () => {
    const { service, storage, log } = setup();
    storage.fail("get");
    expect(await service.shownToday()).toEqual({ kind: "storage_failure", cause: "read" });
    expect(log.entries.some((e) => e.level === "warn")).toBe(true);
  });
});

describe("markShown", () => {
  it("fails with a write outcome and logs when the store cannot be written", async () => {
    const { service, storage, log } = setup({ now: () => at(14) });
    storage.fail("set");
    expect(await service.markShown()).toEqual({ kind: "storage_failure", cause: "write" });
    expect(log.entries.some((e) => e.level === "warn")).toBe(true);
    expect(storage.values.has(AI_FEEDBACK_DAY_KEY)).toBe(false);
  });
});
