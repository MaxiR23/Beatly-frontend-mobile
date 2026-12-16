// apps/mobile/test/screens/aiChat/conversationMeta.test.ts
//
// Tests for the meta line and the accessible label of an AI conversation row.
//
// Tested:
// - conversationMeta
//
// What is covered:
// - today and yesterday: the time, with the day's name in front only when withDay is set; this week: a short weekday and the day; earlier: a day and a short month; each followed by the kind, in English and in Spanish
// - the label joins the title and the meta, and says pinned for a pinned row
// - the day bucket is core's: a conversation updated just before midnight is yesterday
//
// Run with: pnpm --filter @beatly/mobile test -- conversationMeta
//
// SEE: apps/mobile/src/screens/aiChat/conversationMeta.ts

import type { AiConversationListItem } from "@beatly/core";
import { beforeAll, describe, expect, it } from "@jest/globals";

import { i18n } from "../../../src/adapters/i18n.ts";
import { conversationMeta } from "../../../src/screens/aiChat/conversationMeta.ts";

const now = new Date(2026, 11, 15, 12, 0);
const at = (days: number, hour = 10, minute = 30) =>
  new Date(2026, 11, 15 - days, hour, minute).getTime();

const item = (updatedAt: number, overrides: Partial<AiConversationListItem> = {}) => ({
  id: 1,
  title: "Songs for the road",
  kind: "playlist" as const,
  createdAt: updatedAt,
  updatedAt,
  pinned: false,
  ...overrides,
});

const format = (lng: string, updatedAt: number, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(lng, options).format(new Date(updatedAt));

describe.each([
  ["en", "Today", "Yesterday", "Playlist", "Question", "pinned"],
  ["es", "Hoy", "Ayer", "Playlist", "Pregunta", "fijada"],
] as const)("conversationMeta in %s", (lng, today, yesterday, playlist, question, pinned) => {
  beforeAll(async () => {
    await i18n.changeLanguage(lng);
  });
  const t = () => i18n.getFixedT(lng, "aiChat");
  const time = { hour: "2-digit", minute: "2-digit" } as const;

  it("draws today as its time, with the day in front when withDay", () => {
    const hour = format(lng, at(0), time);
    expect(conversationMeta(item(at(0)), now, t(), false).meta).toBe(`${hour} · ${playlist}`);
    expect(conversationMeta(item(at(0)), now, t(), true).meta).toBe(
      `${today} · ${hour} · ${playlist}`,
    );
  });

  it("draws yesterday the same way", () => {
    const hour = format(lng, at(1), time);
    expect(conversationMeta(item(at(1)), now, t(), false).meta).toBe(`${hour} · ${playlist}`);
    expect(conversationMeta(item(at(1)), now, t(), true).meta).toBe(
      `${yesterday} · ${hour} · ${playlist}`,
    );
  });

  it("draws this week as a short weekday and the day, whatever withDay", () => {
    const day = format(lng, at(3), { weekday: "short", day: "numeric" });
    expect(conversationMeta(item(at(3), { kind: "question" }), now, t(), false).meta).toBe(
      `${day} · ${question}`,
    );
    expect(conversationMeta(item(at(3), { kind: "question" }), now, t(), true).meta).toBe(
      `${day} · ${question}`,
    );
  });

  it("draws earlier as a day and a short month", () => {
    const day = format(lng, at(20), { day: "numeric", month: "short" });
    expect(conversationMeta(item(at(20)), now, t(), false).meta).toBe(`${day} · ${playlist}`);
  });

  it("counts a conversation updated just before midnight as yesterday", () => {
    const late = new Date(2026, 11, 14, 23, 59).getTime();
    const hour = format(lng, late, time);
    expect(conversationMeta(item(late), now, t(), true).meta).toBe(
      `${yesterday} · ${hour} · ${playlist}`,
    );
  });

  it("joins the title and the meta in the label, and marks a pinned row", () => {
    const plain = conversationMeta(item(at(0)), now, t(), false);
    expect(plain.label).toBe(`Songs for the road, ${plain.meta}`);
    const marked = conversationMeta(item(at(0), { pinned: true }), now, t(), false);
    expect(marked.label).toBe(`Songs for the road, ${marked.meta}, ${pinned}`);
  });
});
