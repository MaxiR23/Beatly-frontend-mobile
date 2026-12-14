// INFO: the AI history row's summary: the conversation count and the space the history uses, "12 conversations · 340 KB"; the size in KB rounded up below 1 MiB and in MB with one decimal from 1 MiB, with 1 KB = 1024 bytes.
import type { AiHistoryUsage } from "@beatly/core";

import type { useT } from "../../adapters/i18n.ts";

type SettingsT = ReturnType<typeof useT<"settings">>;

const KB = 1024;
const MB = KB * KB;
const TENTHS = 10;

export function historySize(bytes: number, t: SettingsT): string {
  if (bytes < MB) return t("ai.history.sizeKb", { value: Math.ceil(bytes / KB) });
  const tenths = Math.round((bytes / MB) * TENTHS);
  return t("ai.history.sizeMb", {
    whole: Math.floor(tenths / TENTHS),
    tenth: tenths % TENTHS,
  });
}

export function historySummary(usage: AiHistoryUsage, t: SettingsT): string {
  return t("ai.history.summary", {
    count: usage.conversations,
    size: historySize(usage.bytes, t),
  });
}
