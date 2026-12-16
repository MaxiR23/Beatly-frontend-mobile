// INFO: the meta line and the accessible label of a conversation row: when it was last updated and its kind. The day bucket comes from core's groupAiConversations (no date math here), the format from i18next's datetime formatter in the device language: today and yesterday show the time (with the day's name in front when withDay, for a row that has no day title above it), this week a short weekday and the day, earlier a day and a short month.
import { groupAiConversations, type AiConversationListItem } from "@beatly/core";

import type { useT } from "../../adapters/i18n.ts";

export interface ConversationMeta {
  meta: string;
  label: string;
}

export function conversationMeta(
  item: AiConversationListItem,
  now: Date,
  t: ReturnType<typeof useT<"aiChat">>,
  withDay: boolean,
): ConversationMeta {
  const date = new Date(item.updatedAt);
  const groups = groupAiConversations([{ ...item, pinned: false }], now);
  const format = (options: Intl.DateTimeFormatOptions) =>
    t("history.date", { date, formatParams: { date: options } });
  let when: string;
  if (groups.today.length > 0 || groups.yesterday.length > 0) {
    const time = format({ hour: "2-digit", minute: "2-digit" });
    const key = groups.today.length > 0 ? "history.today" : "history.yesterday";
    when = withDay ? t(key, { time }) : time;
  } else if (groups.thisWeek.length > 0) {
    when = format({ weekday: "short", day: "numeric" });
  } else {
    when = format({ day: "numeric", month: "short" });
  }
  const meta = t("history.meta", { when, kind: t(`history.kind.${item.kind}`) });
  const label = t(item.pinned ? "history.rowLabelPinned" : "history.rowLabel", {
    title: item.title,
    meta,
  });
  return { meta, label };
}
