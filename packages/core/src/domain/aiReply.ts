// INFO: the one reply format of the AI chat (ADR 039 (b)): the zod schema that enforces every limit on the client, and the flat JSON schema sent to the three AIs, which accept different subsets of JSON schema, so it has no length or range keyword and the limits are only checked here after parsing.
import { z } from "zod";

export const AI_COVER_FAMILIES = [
  "energia",
  "calma",
  "fiesta",
  "nostalgia",
  "noche",
  "melancolia",
  "calle",
  "verano",
] as const;
export type AiCoverFamily = (typeof AI_COVER_FAMILIES)[number];

export const AI_LIMITS = {
  text: 1200,
  title: 60,
  minTracks: 10,
  maxTracks: 30,
  field: 200,
  hue: 30,
} as const;

export const aiCoverSchema = z.object({
  family: z.enum(AI_COVER_FAMILIES),
  hue: z.number().int().min(-AI_LIMITS.hue).max(AI_LIMITS.hue),
});
export type AiCover = z.infer<typeof aiCoverSchema>;

// The same rule the backend sets on the tracks it resolves: no control character.
const noControl = (value: string): boolean => {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
};
const trackField = z.string().trim().min(1).max(AI_LIMITS.field).refine(noControl);

export const aiTrackSchema = z.object({ artist: trackField, title: trackField });
export type AiTrack = z.infer<typeof aiTrackSchema>;

// Unknown and null sibling keys are ignored: the flat format sends all five keys.
export const aiReplySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("answer"), text: z.string().trim().min(1).max(AI_LIMITS.text) }),
  z.object({
    type: z.literal("playlist"),
    title: z.string().trim().min(1).max(AI_LIMITS.title),
    tracks: z.array(aiTrackSchema).min(AI_LIMITS.minTracks).max(AI_LIMITS.maxTracks),
    cover: aiCoverSchema,
  }),
  z.object({ type: z.literal("refusal") }),
]);
export type AiReply = z.infer<typeof aiReplySchema>;

export type AiNullableSpelling = "anyOf" | "typeArray";

type JsonSchema = Record<string, unknown>;

// The flat object of the format: one root object, all five keys required, four nullable, nothing but `type`, `enum`, `items`, `properties`, `required`, `additionalProperties`.
export function aiReplyJsonSchema(nullable: AiNullableSpelling): JsonSchema {
  const orNull = (schema: JsonSchema & { type: string }): JsonSchema =>
    nullable === "anyOf"
      ? { anyOf: [schema, { type: "null" }] }
      : { ...schema, type: [schema.type, "null"] };
  const object = (properties: Record<string, JsonSchema>): JsonSchema & { type: string } => ({
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  });
  return object({
    type: { type: "string", enum: ["answer", "playlist", "refusal"] },
    text: orNull({ type: "string" }),
    title: orNull({ type: "string" }),
    tracks: orNull({
      type: "array",
      items: object({ artist: { type: "string" }, title: { type: "string" } }),
    }),
    cover: orNull(
      object({
        family: { type: "string", enum: [...AI_COVER_FAMILIES] },
        hue: { type: "integer" },
      }),
    ),
  });
}
