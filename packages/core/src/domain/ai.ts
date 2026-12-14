// INFO: the schemas of the Beatly API's ai domain (docs/api/ai.md): the result of POST /ai/resolve-tracks, found songs in the request's order and the count not found; the body of POST /ai/feedback with its limits and enums (an absent optional key is omitted, an unknown key is a 422); and the backend's control-character rule.
import { z } from "zod";

import type { AiProviderId } from "../services/aiProvider.ts";
import { searchSongSchema } from "./search.ts";

// U+0000..U+001F, U+007F..U+009F (Unicode Cc) and U+2028, U+2029: the backend's has_control_characters (core/text.py).
export function hasControlCharacters(
  value: string,
  allowed: ReadonlySet<string> = new Set(),
): boolean {
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    const cc = code <= 0x1f || (code >= 0x7f && code <= 0x9f);
    if ((cc && !allowed.has(ch)) || code === 0x2028 || code === 0x2029) return true;
  }
  return false;
}

export const resolveTracksResultSchema = z.object({
  found: z.array(searchSongSchema),
  not_found: z.number().int().min(0),
});
export type ResolveTracksResult = z.infer<typeof resolveTracksResultSchema>;

// The backend's limits, in code points (docs/api/ai.md): the prompt and the comment up to 500, the model 1 to 100.
export const AI_FEEDBACK_LIMITS = { text: 500, model: 100 } as const;
export const AI_FEEDBACK_REASONS = [
  "not_what_i_asked",
  "missing_songs",
  "wrong_songs",
  "other",
] as const;
export const AI_FEEDBACK_MOODS = ["good", "meh", "bad"] as const;
export type AiFeedbackReason = (typeof AI_FEEDBACK_REASONS)[number];
export type AiFeedbackMood = (typeof AI_FEEDBACK_MOODS)[number];

// The body of POST /ai/feedback: only these keys, an absent optional key is omitted.
export type AiFeedbackBody = {
  readonly provider: AiProviderId;
  readonly model: string;
  readonly prompt?: string;
  readonly comment?: string;
  readonly tracks_requested?: number;
  readonly tracks_found?: number;
  readonly playlist_id?: string;
} & (
  | {
      readonly kind: "playlist";
      readonly vote: "up" | "down";
      readonly reason?: AiFeedbackReason;
    }
  | { readonly kind: "session"; readonly mood: AiFeedbackMood }
);
