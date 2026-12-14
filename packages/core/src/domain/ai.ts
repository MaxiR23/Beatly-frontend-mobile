// INFO: the schemas of the Beatly API's ai domain (docs/api/ai.md): the result of POST /ai/resolve-tracks, found songs in the request's order and the count not found; and the backend's control-character rule.
import { z } from "zod";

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
