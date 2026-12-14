// apps/mobile/test/screens/aiChat/aiTab.test.ts
//
// Tests for the AI tab's entry and the tabs the bar shows.
//
// Tested:
// - aiTab, tabsFor, isAiTab
//
// What is covered:
// - the four tabs alone without an active key, in their order
// - the AI tab last, after the four, with an active key, with its label key, glyph and system symbol
// - the AI tab recognised by its route name and no other tab
//
// Run with: pnpm --filter @beatly/mobile test -- aiTab
//
// SEE: apps/mobile/src/screens/aiChat/aiTab.ts

import { describe, expect, it } from "@jest/globals";

import { aiTab, isAiTab, tabsFor } from "../../../src/screens/aiChat/aiTab.ts";

const four = [
  { name: "(home)" },
  { name: "(explore)" },
  { name: "(search)" },
  { name: "(library)" },
];

describe("tabsFor", () => {
  it("shows the four tabs and no AI tab without an active key", () => {
    expect(tabsFor(four, false).map((tab) => tab.name)).toEqual([
      "(home)",
      "(explore)",
      "(search)",
      "(library)",
    ]);
  });

  it("adds the AI tab after the four with an active key", () => {
    expect(tabsFor(four, true).map((tab) => tab.name)).toEqual([
      "(home)",
      "(explore)",
      "(search)",
      "(library)",
      "ai",
    ]);
  });
});

describe("aiTab", () => {
  it("is the sparkles tab labelled by the ai key of the tabs namespace", () => {
    expect(aiTab).toMatchObject({ name: "ai", label: "ai", icon: "sparkles", sf: "sparkles" });
  });

  it("is recognised by its route name only", () => {
    expect(isAiTab("ai")).toBe(true);
    expect(isAiTab("(home)")).toBe(false);
  });
});
