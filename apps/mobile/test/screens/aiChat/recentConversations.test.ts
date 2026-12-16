// apps/mobile/test/screens/aiChat/recentConversations.test.ts
//
// Tests for the pick of the conversations the Recientes sheet draws.
//
// Tested:
// - recentConversations
//
// What is covered:
// - the four most recently updated, pinned or not: five old pinned ones and one recent unpinned one give the recent one first
// - fewer than four, none, ties by id (latest first), and the ones pending deletion left out before the pick
// - the input is not changed
//
// Run with: pnpm --filter @beatly/mobile test -- recentConversations
//
// SEE: apps/mobile/src/screens/aiChat/recentConversations.ts

import type { AiConversationListItem } from "@beatly/core";
import { describe, expect, it } from "@jest/globals";

import { recentConversations } from "../../../src/screens/aiChat/recentConversations.ts";

const item = (id: number, updatedAt: number, pinned = false): AiConversationListItem => ({
  id,
  title: `title ${String(id)}`,
  kind: "question",
  createdAt: updatedAt,
  updatedAt,
  pinned,
});

const ids = (items: readonly AiConversationListItem[]) => items.map((entry) => entry.id);

describe("recentConversations", () => {
  it("puts a recent unpinned conversation first, ahead of five old pinned ones", () => {
    const listed = [
      item(1, 100, true),
      item(2, 110, true),
      item(3, 120, true),
      item(4, 130, true),
      item(5, 140, true),
      item(6, 900),
    ];
    expect(ids(recentConversations(listed, []))).toEqual([6, 5, 4, 3]);
  });

  it("keeps fewer than four as they are, newest first, and gives none for none", () => {
    expect(ids(recentConversations([item(1, 10), item(2, 20)], []))).toEqual([2, 1]);
    expect(recentConversations([], [])).toEqual([]);
  });

  it("breaks a tie by id, latest first", () => {
    expect(ids(recentConversations([item(1, 50), item(3, 50), item(2, 50)], []))).toEqual([
      3, 2, 1,
    ]);
  });

  it("leaves out the conversations pending deletion before it picks", () => {
    const listed = [item(1, 10), item(2, 20), item(3, 30), item(4, 40), item(5, 50)];
    expect(ids(recentConversations(listed, [5, 4]))).toEqual([3, 2, 1]);
  });

  it("does not change its input", () => {
    const listed = [item(1, 10, true), item(2, 20), item(3, 5)];
    const before = JSON.stringify(listed);
    recentConversations(listed, [3]);
    expect(JSON.stringify(listed)).toBe(before);
  });
});
