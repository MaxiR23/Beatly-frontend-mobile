// apps/mobile/test/screens/player/sourceDestination.test.ts
//
// Tests for the destination of the player's "playing from".
//
// Tested:
// - sourceDestination
//
// What is covered:
// - a playlist source to /playlist/[id]; an ai source to /playlist-ai/[id] only while it is known
// - no destination for an unknown ai source, an album, an artist, a genre playlist, liked, a search, a track or no source
//
// Run with: pnpm --filter @beatly/mobile test -- sourceDestination
//
// SEE: apps/mobile/src/screens/player/sourceDestination.ts

import type { PlaybackSource } from "@beatly/core";
import { describe, expect, it } from "@jest/globals";

import { sourceDestination } from "../../../src/screens/player/sourceDestination.ts";

const of = (kind: PlaybackSource["kind"]): PlaybackSource => ({ kind, id: "x1", name: "Name" });

describe("sourceDestination", () => {
  it("opens a playlist by its id", () => {
    expect(sourceDestination(of("playlist"), false)).toEqual({
      pathname: "/playlist/[id]",
      params: { id: "x1" },
    });
  });

  it("opens an ai source by its id while it is in the store", () => {
    expect(sourceDestination(of("ai"), true)).toEqual({
      pathname: "/playlist-ai/[id]",
      params: { id: "x1" },
    });
  });

  it("has no destination for an ai source no longer in the store", () => {
    expect(sourceDestination(of("ai"), false)).toBeNull();
  });

  it.each(["album", "artist", "genre_playlist", "liked", "search", "track"] as const)(
    "has no destination for a %s source",
    (kind) => {
      expect(sourceDestination(of(kind), true)).toBeNull();
    },
  );

  it("has no destination without a source", () => {
    expect(sourceDestination(null, true)).toBeNull();
  });
});
