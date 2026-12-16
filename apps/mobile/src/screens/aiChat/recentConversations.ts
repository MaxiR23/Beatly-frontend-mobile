// INFO: the conversations the Recientes sheet draws: the four most recently updated, pinned or not (ties by id, latest first), from what list() returned, after dropping the ones pending deletion. A pure pick over device data read whole: core's list puts the pinned first, which would hide the conversation just used behind four old pinned ones, and there is no backend to order it. The input is not changed.
import type { AiConversationListItem } from "@beatly/core";

export const RECENT_CONVERSATIONS = 4;

export function recentConversations(
  items: readonly AiConversationListItem[],
  pendingIds: readonly number[],
): readonly AiConversationListItem[] {
  return items
    .filter((item) => !pendingIds.includes(item.id))
    .sort((a, b) => b.updatedAt - a.updatedAt || b.id - a.id)
    .slice(0, RECENT_CONVERSATIONS);
}
