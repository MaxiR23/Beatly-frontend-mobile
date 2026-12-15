// packages/core/test/domain/aiHistory.test.ts
//
// Tests for the AI history's pure helpers.
//
// Tested:
// - groupAiConversations: pinned first whatever its date; today, yesterday, this week (2 to 6 local days ago) and before; a time later than now is today; the local midnight edges; the input order kept in each group; no items is five empty groups
// - groupAiConversations across a daylight saving change (23 and 25 hour days, the time zone set for this file only): yesterday and this week stay right
// - aiConversationTitleSchema: trims; 80 characters accepted, 81 rejected; blank becomes empty
//
// What is covered:
// - the local calendar day, built with local Date constructors so the result does not depend on the machine's time zone; the daylight saving test sets TZ in this file's own process (vitest forks per file) and restores it
// - Not applicable: expected empty and api failure as service cases, these are pure functions with no port
//
// Run with: pnpm --filter @beatly/core test -- domain/aiHistory
//
// SEE: packages/core/src/domain/aiHistory.ts

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  AI_CONVERSATION_TITLE_MAX,
  aiConversationTitleSchema,
  groupAiConversations,
  type AiConversationListItem,
} from "../../src/domain/aiHistory.ts";

const now = new Date(2026, 11, 15, 10);

const item = (id: number, updated: Date, pinned = false): AiConversationListItem => ({
  id,
  title: `Title ${String(id)}`,
  kind: "question",
  createdAt: updated.getTime(),
  updatedAt: updated.getTime(),
  pinned,
});

const ids = (items: readonly AiConversationListItem[]): number[] => items.map((i) => i.id);

describe("groupAiConversations", () => {
  it("puts each item in its bucket by local day", () => {
    const groups = groupAiConversations(
      [
        item(1, new Date(2026, 11, 15, 9)),
        item(2, new Date(2026, 11, 14, 23)),
        item(3, new Date(2026, 11, 13, 12)),
        item(4, new Date(2026, 11, 9, 12)),
        item(5, new Date(2026, 11, 8, 12)),
        item(6, new Date(2026, 0, 1)),
      ],
      now,
    );
    expect(ids(groups.today)).toEqual([1]);
    expect(ids(groups.yesterday)).toEqual([2]);
    expect(ids(groups.thisWeek)).toEqual([3, 4]);
    expect(ids(groups.before)).toEqual([5, 6]);
    expect(groups.pinned).toEqual([]);
  });

  it("puts pinned items in pinned whatever their date", () => {
    const groups = groupAiConversations(
      [item(1, new Date(2025, 0, 1), true), item(2, new Date(2026, 11, 15, 8), true)],
      now,
    );
    expect(ids(groups.pinned)).toEqual([1, 2]);
    expect(ids(groups.today)).toEqual([]);
    expect(ids(groups.before)).toEqual([]);
  });

  it("a time later than now is today", () => {
    const groups = groupAiConversations(
      [item(1, new Date(2026, 11, 16, 3)), item(2, new Date(2027, 5, 1))],
      now,
    );
    expect(ids(groups.today)).toEqual([1, 2]);
  });

  it("counts calendar days at the midnight edges", () => {
    const early = new Date(2026, 11, 15, 0, 30);
    const groups = groupAiConversations(
      [
        item(1, new Date(2026, 11, 15, 0, 1)),
        item(2, new Date(2026, 11, 14, 23, 30)),
        item(3, new Date(2026, 11, 13, 23, 59)),
        item(4, new Date(2026, 11, 8, 23, 59)),
      ],
      early,
    );
    expect(ids(groups.today)).toEqual([1]);
    expect(ids(groups.yesterday)).toEqual([2]);
    expect(ids(groups.thisWeek)).toEqual([3]);
    expect(ids(groups.before)).toEqual([4]);
  });

  it("keeps the input order inside each group", () => {
    const groups = groupAiConversations(
      [
        item(3, new Date(2026, 11, 15, 1)),
        item(1, new Date(2026, 11, 15, 9)),
        item(2, new Date(2026, 11, 15, 5)),
      ],
      now,
    );
    expect(ids(groups.today)).toEqual([3, 1, 2]);
  });

  it("no items is five empty groups", () => {
    expect(groupAiConversations([], now)).toEqual({
      pinned: [],
      today: [],
      yesterday: [],
      thisWeek: [],
      before: [],
    });
  });
});

describe("aiConversationTitleSchema", () => {
  it("trims the title", () => {
    expect(aiConversationTitleSchema.parse("  Road trip  ")).toBe("Road trip");
  });

  it("accepts 80 characters and rejects 81", () => {
    expect(aiConversationTitleSchema.safeParse("a".repeat(AI_CONVERSATION_TITLE_MAX)).success).toBe(
      true,
    );
    expect(
      aiConversationTitleSchema.safeParse("a".repeat(AI_CONVERSATION_TITLE_MAX + 1)).success,
    ).toBe(false);
  });

  it("counts the length after trimming", () => {
    expect(aiConversationTitleSchema.safeParse(` ${"a".repeat(80)} `).success).toBe(true);
  });

  it("a blank title becomes empty", () => {
    expect(aiConversationTitleSchema.parse("   ")).toBe("");
  });
});

describe("groupAiConversations across a daylight saving change", () => {
  let previous: string | undefined;
  beforeAll(() => {
    previous = process.env.TZ;
    process.env.TZ = "America/New_York";
  });
  afterAll(() => {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  });

  it("the time zone of the test is the one with the change", () => {
    // 2026-03-08 is a 23 hour day in New York: midnight is UTC-5, the next midnight UTC-4.
    expect(new Date(2026, 2, 8).getTimezoneOffset()).toBe(300);
    expect(new Date(2026, 2, 9).getTimezoneOffset()).toBe(240);
  });

  it("a 23 hour day (spring forward) still counts as one day", () => {
    const groups = groupAiConversations(
      [
        item(1, new Date(2026, 2, 8, 0, 30)),
        item(2, new Date(2026, 2, 7, 23, 30)),
        item(3, new Date(2026, 2, 3, 12)),
        item(4, new Date(2026, 2, 2, 12)),
      ],
      new Date(2026, 2, 9, 10),
    );
    expect(ids(groups.yesterday)).toEqual([1]);
    expect(ids(groups.thisWeek)).toEqual([2, 3]);
    expect(ids(groups.before)).toEqual([4]);
  });

  it("a 25 hour day (fall back) still counts as one day", () => {
    const groups = groupAiConversations(
      [
        item(1, new Date(2026, 10, 1, 23, 30)),
        item(2, new Date(2026, 9, 31, 23, 30)),
        item(3, new Date(2026, 9, 27, 12)),
        item(4, new Date(2026, 9, 26, 12)),
      ],
      new Date(2026, 10, 2, 0, 30),
    );
    expect(ids(groups.yesterday)).toEqual([1]);
    expect(ids(groups.thisWeek)).toEqual([2, 3]);
    expect(ids(groups.before)).toEqual([4]);
  });
});
