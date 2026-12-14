// packages/core/test/domain/aiReply.test.ts
//
// Tests for the one AI reply format: the zod schema that enforces every limit and the flat JSON schema sent to the AIs.
//
// Tested:
// - aiReplySchema, aiReplyJsonSchema, aiCoverSchema
//
// What is covered:
// - each of the three types parses at its limits: 1200 characters, 60 characters, 10 and 30 tracks, hue -30 and 30, every family
// - rejected: 1201 and 61 characters, 9 and 31 tracks, hue 31 and 12.5, an unknown family, a control character (Cc and U+2028), accented letters and emoji accepted, a field of 201 characters, a missing field, a blank text, an unknown type
// - a field is trimmed, null siblings of the flat format are ignored, and a refusal needs nothing else
// - the JSON schema sent: every key required, nullable spelled per AI, additionalProperties false everywhere, none of the length or range keywords
//
// Run with: pnpm --filter @beatly/core test -- domain/aiReply
//
// SEE: packages/core/src/domain/aiReply.ts

import { describe, expect, it } from "vitest";

import {
  AI_COVER_FAMILIES,
  AI_LIMITS,
  aiReplyJsonSchema,
  aiReplySchema,
} from "../../src/domain/aiReply.ts";

const tracks = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    artist: `Artist ${String(i)}`,
    title: `Song ${String(i)}`,
  }));
const playlist = (over: Record<string, unknown> = {}) => ({
  type: "playlist",
  text: null,
  title: "Night drive",
  tracks: tracks(10),
  cover: { family: "noche", hue: 0 },
  ...over,
});

describe("aiReplySchema", () => {
  it("parses an answer up to 1200 characters, ignoring the null siblings", () => {
    const flat = { type: "answer", text: "a".repeat(1200), title: null, tracks: null, cover: null };
    expect(aiReplySchema.parse(flat)).toEqual({ type: "answer", text: "a".repeat(1200) });
  });

  it("trims the text and rejects a blank one, 1201 characters and a missing one", () => {
    expect(aiReplySchema.parse({ type: "answer", text: "  hi  " })).toEqual({
      type: "answer",
      text: "hi",
    });
    for (const text of ["   ", "a".repeat(1201), null, undefined]) {
      expect(aiReplySchema.safeParse({ type: "answer", text }).success).toBe(false);
    }
  });

  it.each([10, 30])("parses a playlist of %i tracks with a 60 character title", (n) => {
    const parsed = aiReplySchema.parse(playlist({ tracks: tracks(n), title: "t".repeat(60) }));
    expect(parsed).toMatchObject({ type: "playlist", title: "t".repeat(60) });
    expect(parsed.type === "playlist" && parsed.tracks).toHaveLength(n);
  });

  it.each(AI_COVER_FAMILIES)("accepts the family %s and the hue limits", (family) => {
    for (const hue of [-AI_LIMITS.hue, AI_LIMITS.hue]) {
      expect(aiReplySchema.safeParse(playlist({ cover: { family, hue } })).success).toBe(true);
    }
  });

  it.each([
    ["9 tracks", { tracks: tracks(9) }],
    ["31 tracks", { tracks: tracks(31) }],
    ["a 61 character title", { title: "t".repeat(61) }],
    ["a blank title", { title: " " }],
    ["a null title", { title: null }],
    ["a null cover", { cover: null }],
    ["hue 31", { cover: { family: "noche", hue: 31 } }],
    ["hue -31", { cover: { family: "noche", hue: -31 } }],
    ["hue 12.5", { cover: { family: "noche", hue: 12.5 } }],
    ["an unknown family", { cover: { family: "rock", hue: 0 } }],
    ["a control character", { tracks: [...tracks(9), { artist: "A\u0000", title: "B" }] }],
    ["U+0085 in an artist", { tracks: [...tracks(9), { artist: "A\u0085", title: "B" }] }],
    ["U+009F in a title", { tracks: [...tracks(9), { artist: "A", title: "B\u009f" }] }],
    ["U+2028 in a title", { tracks: [...tracks(9), { artist: "A", title: "B\u2028C" }] }],
    ["a newline in a title", { tracks: [...tracks(9), { artist: "A", title: "B\nC" }] }],
    ["a 201 character artist", { tracks: [...tracks(9), { artist: "a".repeat(201), title: "B" }] }],
    ["a missing title field", { tracks: [...tracks(9), { artist: "A" }] }],
  ])("rejects a playlist with %s", (_name, over) => {
    expect(aiReplySchema.safeParse(playlist(over)).success).toBe(false);
  });

  it("accepts accented letters and emoji in a track", () => {
    expect(
      aiReplySchema.safeParse(
        playlist({ tracks: [...tracks(9), { artist: "Beyoncé", title: "Ñandú 🎵" }] }),
      ).success,
    ).toBe(true);
  });

  it("parses a refusal with nothing else and rejects an unknown type", () => {
    expect(aiReplySchema.parse({ type: "refusal" })).toEqual({ type: "refusal" });
    expect(
      aiReplySchema.parse({ type: "refusal", text: null, title: null, tracks: null, cover: null }),
    ).toEqual({ type: "refusal" });
    expect(aiReplySchema.safeParse({ type: "poem", text: "x" }).success).toBe(false);
  });
});

describe("aiReplyJsonSchema", () => {
  const FORBIDDEN = [
    "minLength",
    "maxLength",
    "minimum",
    "maximum",
    "minItems",
    "maxItems",
    "oneOf",
  ];

  it.each(["anyOf", "typeArray"] as const)("has no length or range keyword (%s)", (spelling) => {
    const text = JSON.stringify(aiReplyJsonSchema(spelling));
    for (const keyword of FORBIDDEN) expect(text).not.toContain(`"${keyword}"`);
  });

  it("requires every key and closes every object", () => {
    const schema = aiReplyJsonSchema("anyOf") as {
      required: string[];
      additionalProperties: boolean;
    };
    expect(schema.required).toEqual(["type", "text", "title", "tracks", "cover"]);
    expect(schema.additionalProperties).toBe(false);
    const text = JSON.stringify(schema);
    const objects = text.match(/"type":"object"/g)?.length ?? 0;
    expect(text.match(/"additionalProperties":false/g)?.length).toBe(objects);
    expect(text).toContain('"type":"integer"');
  });

  it("spells nullable as anyOf with null", () => {
    const { properties } = aiReplyJsonSchema("anyOf") as { properties: Record<string, unknown> };
    expect(properties.text).toEqual({ anyOf: [{ type: "string" }, { type: "null" }] });
    expect(JSON.stringify(properties.cover)).toContain('"anyOf"');
  });

  it("spells nullable as a type array", () => {
    const { properties } = aiReplyJsonSchema("typeArray") as {
      properties: Record<string, unknown>;
    };
    expect(properties.text).toEqual({ type: ["string", "null"] });
    expect(properties.tracks).toMatchObject({ type: ["array", "null"] });
    expect(properties.cover).toMatchObject({ type: ["object", "null"] });
    expect(JSON.stringify(properties)).not.toContain("anyOf");
    expect(properties.type).toEqual({
      type: "string",
      enum: ["answer", "playlist", "refusal"],
    });
  });
});
