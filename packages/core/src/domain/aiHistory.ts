// INFO: the AI chat history as the chat draws it (AiHistoryEntry, whose id is the message's seq) and the zod schemas of the rows and JSON columns of the three AI tables (ai_conversations, ai_messages, ai_playlists, with the vote of a playlist message) that validate what is read back from the local database (ADR 039 (i)), the conversation list item the history screens draw and its grouping by local day.
import { z } from "zod";

import type { AiProviderId } from "../services/aiProvider.ts";
import { AI_FEEDBACK_REASONS, type AiFeedbackReason } from "./ai.ts";
import { aiCoverSchema, aiReplySchema, type AiReply } from "./aiReply.ts";
import { searchSongSchema, type SearchSong } from "./search.ts";

export type PlaylistReply = Extract<AiReply, { type: "playlist" }>;

// Where a playlist reply came from: what the user asked, and the AI and model that answered.
export interface AiPlaylistOrigin {
  readonly prompt: string;
  readonly provider: AiProviderId;
  readonly model: string;
}

export type AiResolution =
  | { readonly state: "resolved"; readonly found: readonly SearchSong[]; readonly notFound: number }
  | { readonly state: "failed" }
  | { readonly state: "rate_limited" };

// The user's vote on a playlist message; a down vote carries its reason.
export type AiPlaylistVote =
  { readonly vote: "up" } | { readonly vote: "down"; readonly reason: AiFeedbackReason };

export type AiHistoryEntry =
  | { readonly id: number; readonly role: "user"; readonly text: string }
  | {
      readonly id: number;
      readonly role: "ai";
      readonly kind: "answer";
      readonly reply: Extract<AiReply, { type: "answer" }>;
    }
  | {
      readonly id: number;
      readonly role: "ai";
      readonly kind: "playlist";
      readonly reply: PlaylistReply;
      // The id of the unsaved playlist: its store entry, its route and its playback source.
      readonly playlistId: string;
      readonly origin: AiPlaylistOrigin;
      readonly resolution: AiResolution;
      // The user's vote on this playlist, once given; null until then.
      readonly vote: AiPlaylistVote | null;
    }
  | {
      readonly id: number;
      readonly role: "ai";
      readonly kind: "refusal" | "invalid" | "unanswered" | "key_rejected";
      // The user entry this one answers, so a retry resends it.
      readonly forId: number;
    };

// The three AIs of ADR 039, as AiProviderId; a stored value outside them fails the read.
const storedProviderSchema = z.enum(["claude", "openai", "gemini"]);

export const aiConversationRowSchema = z.object({
  id: z.number().int(),
  created_at: z.number().int(),
  provider: storedProviderSchema.nullable(),
  model: z.string().nullable(),
  title: z.string().nullable(),
  pinned_at: z.number().int().nullable(),
  updated_at: z.number().int(),
});

export const aiConversationListRowSchema = z.object({
  id: z.number().int(),
  created_at: z.number().int(),
  updated_at: z.number().int(),
  title: z.string().nullable(),
  pinned_at: z.number().int().nullable(),
  first_text: z.string().nullable(),
  has_playlist: z.number().int(),
});

// Counted in UTF-16 units, the unit of a TextInput's maxLength.
export const AI_CONVERSATION_TITLE_MAX = 80;
export const aiConversationTitleSchema = z.string().trim().max(AI_CONVERSATION_TITLE_MAX);

export interface AiConversationListItem {
  readonly id: number;
  // The user's name for it, or its first user message trimmed.
  readonly title: string;
  // playlist when one of its messages is a playlist reply, else question.
  readonly kind: "playlist" | "question";
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly pinned: boolean;
}

export interface AiConversationGroups {
  readonly pinned: readonly AiConversationListItem[];
  readonly today: readonly AiConversationListItem[];
  readonly yesterday: readonly AiConversationListItem[];
  readonly thisWeek: readonly AiConversationListItem[];
  readonly before: readonly AiConversationListItem[];
}

const startOfDay = (date: Date): number =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

// Buckets the already ordered items by the local calendar day of their last update; pinned ones go first whatever their date; the input order is kept inside each group.
export function groupAiConversations(
  items: readonly AiConversationListItem[],
  now: Date,
): AiConversationGroups {
  const pinned: AiConversationListItem[] = [];
  const today: AiConversationListItem[] = [];
  const yesterday: AiConversationListItem[] = [];
  const thisWeek: AiConversationListItem[] = [];
  const before: AiConversationListItem[] = [];
  const base = startOfDay(now);
  for (const item of items) {
    if (item.pinned) {
      pinned.push(item);
      continue;
    }
    // Rounded so a daylight saving day of 23 or 25 hours still counts as one day.
    const days = Math.round((base - startOfDay(new Date(item.updatedAt))) / 86_400_000);
    if (days <= 0) today.push(item);
    else if (days === 1) yesterday.push(item);
    else if (days <= 6) thisWeek.push(item);
    else before.push(item);
  }
  return { pinned, today, yesterday, thisWeek, before };
}

export const aiMessageRowSchema = z.object({
  conversation_id: z.number().int(),
  seq: z.number().int(),
  role: z.enum(["user", "ai"]),
  kind: z.enum(["text", "answer", "playlist", "refusal", "invalid", "unanswered", "key_rejected"]),
  text: z.string().nullable(),
  reply: z.string().nullable(),
  for_seq: z.number().int().nullable(),
  provider: storedProviderSchema.nullable(),
  model: z.string().nullable(),
  playlist_id: z.string().nullable(),
  resolution: z.string().nullable(),
  vote: z.enum(["up", "down"]).nullable(),
  vote_reason: z.enum(AI_FEEDBACK_REASONS).nullable(),
});
export type AiMessageRow = z.infer<typeof aiMessageRowSchema>;

export const aiPlaylistRowSchema = z.object({
  id: z.string(),
  created_at: z.number().int(),
  title: z.string(),
  cover: z.string(),
  songs: z.string(),
  seen_card: z.number().int(),
  seen_header: z.number().int(),
  saved_id: z.string().nullable(),
});
export type AiPlaylistRow = z.infer<typeof aiPlaylistRowSchema>;

// The JSON columns.
export const aiStoredResolutionSchema = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("resolved"),
    found: z.array(searchSongSchema),
    not_found: z.number().int(),
  }),
  z.object({ state: z.literal("failed") }),
  z.object({ state: z.literal("rate_limited") }),
]);
export const aiStoredReplySchema = aiReplySchema;
export const aiStoredCoverSchema = aiCoverSchema;
export const aiStoredSongsSchema = z.array(searchSongSchema);
