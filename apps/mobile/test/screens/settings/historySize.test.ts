// apps/mobile/test/screens/settings/historySize.test.ts
//
// Tests for the AI history row's size and summary.
//
// Tested:
// - historySize, historySummary
//
// What is covered:
// - KB rounded up below 1 MiB (0 bytes is 0 KB, 1 byte is 1 KB, 348160 bytes is 340 KB), MB with one decimal from 1 MiB in en and es, 1.25 MiB rounding to 1.3
// - the summary with the count and the size, plural and singular
// - Not applicable: ok:false and transport failure, the helper only formats numbers
//
// Run with: pnpm --filter @beatly/mobile test -- historySize
//
// SEE: apps/mobile/src/screens/settings/historySize.ts

import { describe, expect, it } from "@jest/globals";

import { i18n, useT } from "../../../src/adapters/i18n.ts";
import { historySize, historySummary } from "../../../src/screens/settings/historySize.ts";

const MIB = 1024 * 1024;

const en = useT("settings");
const es = i18n.getFixedT("es", "settings");

describe("historySize", () => {
  it("rounds KB up below 1 MiB", () => {
    expect(historySize(0, en)).toBe("0 KB");
    expect(historySize(1, en)).toBe("1 KB");
    expect(historySize(348160, en)).toBe("340 KB");
  });

  it("draws MB with one decimal from 1 MiB, with the comma in es", () => {
    expect(historySize(MIB, en)).toBe("1.0 MB");
    expect(historySize(MIB, es)).toBe("1,0 MB");
    expect(historySize(MIB * 1.25, en)).toBe("1.3 MB");
  });
});

describe("historySummary", () => {
  it("joins the plural count and the size", () => {
    expect(historySummary({ conversations: 12, bytes: 348160 }, en)).toBe(
      "12 conversations · 340 KB",
    );
  });

  it("uses the singular for one conversation", () => {
    expect(historySummary({ conversations: 1, bytes: 1 }, en)).toBe("1 conversation · 1 KB");
  });
});
