// apps/mobile/test/screens/trackMenu/trackMenuItems.test.ts
//
// Tests for the track menu items.
//
// Tested:
// - trackMenuItems
//
// What is covered:
// - ask the AI first only while the AI is active
// - all seven items in order for a full track in an own playlist, unlike when liked
// - like and add hidden without album or cover, add hidden without a duration
// - go to artist with the first artist, hidden when it has no id, go to album hidden without an album id
// - remove hidden outside an own playlist, credits always offered, report a problem always offered and last
//
// Run with: pnpm --filter @beatly/mobile test -- trackMenuItems
//
// SEE: apps/mobile/src/screens/trackMenu/trackMenuItems.ts

import type { PlayableTrack } from "@beatly/core";
import { describe, expect, it } from "@jest/globals";

import { trackMenuItems } from "../../../src/screens/trackMenu/trackMenuItems.ts";

const full: PlayableTrack = {
  trackId: "t1",
  title: "Song",
  artists: [
    { id: "ar1", name: "Ann" },
    { id: null, name: "Guest" },
  ],
  album: "Album",
  albumId: "al1",
  coverUrl: "test://img/t1",
  image: null,
  durationSeconds: 200,
};

const keys = (
  track: PlayableTrack,
  ctx = { liked: false, ownPlaylistId: null as string | null, aiActive: false },
) => trackMenuItems(track, ctx).map((item) => item.key);

describe("trackMenuItems", () => {
  it("offers all seven in order for a full track in an own playlist", () => {
    expect(keys(full, { liked: false, ownPlaylistId: "p1", aiActive: false })).toEqual([
      "like",
      "addToPlaylist",
      "goToArtist",
      "goToAlbum",
      "credits",
      "removeFromPlaylist",
      "report",
    ]);
  });

  it("marks only the remove item destructive", () => {
    const items = trackMenuItems(full, { liked: false, ownPlaylistId: "p1", aiActive: false });
    expect(items.filter((item) => item.destructive).map((item) => item.key)).toEqual([
      "removeFromPlaylist",
    ]);
  });

  it("offers ask the AI first, with the sparkles icon, only while the AI is active", () => {
    const ctx = { liked: false, ownPlaylistId: null, aiActive: true };
    const items = trackMenuItems(full, ctx);
    expect(items[0]).toEqual({
      key: "askAi",
      labelKey: "items.askAi",
      icon: "sparkles",
      destructive: false,
    });
    expect(items.map((item) => item.key)).toEqual([
      "askAi",
      "like",
      "addToPlaylist",
      "goToArtist",
      "goToAlbum",
      "credits",
      "report",
    ]);
    expect(keys(full)).not.toContain("askAi");
    // Offered for any track, even one with nothing else to do.
    expect(
      trackMenuItems({ ...full, album: null, albumId: null, coverUrl: null, artists: [] }, ctx).map(
        (item) => item.key,
      ),
    ).toEqual(["askAi", "credits", "report"]);
  });

  it("offers unlike when liked", () => {
    expect(keys(full, { liked: true, ownPlaylistId: null, aiActive: false })[0]).toBe("unlike");
  });

  it("hides like and add without album or cover", () => {
    expect(keys({ ...full, album: null, albumId: null, coverUrl: null })).toEqual([
      "goToArtist",
      "credits",
      "report",
    ]);
    expect(keys({ ...full, coverUrl: null })).toEqual([
      "goToArtist",
      "goToAlbum",
      "credits",
      "report",
    ]);
  });

  it("hides add without a duration but keeps like", () => {
    expect(keys({ ...full, durationSeconds: null })).toEqual([
      "like",
      "goToArtist",
      "goToAlbum",
      "credits",
      "report",
    ]);
  });

  it("goes to the first artist", () => {
    const item = trackMenuItems(full, { liked: false, ownPlaylistId: null, aiActive: false }).find(
      (candidate) => candidate.key === "goToArtist",
    );
    expect(item?.artistId).toBe("ar1");
  });

  it("hides go to artist when the first artist has no id, even if a later one has", () => {
    expect(
      keys({
        ...full,
        artists: [
          { id: null, name: "Guest" },
          { id: "ar2", name: "Bob" },
        ],
      }),
    ).not.toContain("goToArtist");
  });

  it("hides go to album without an album id", () => {
    expect(keys({ ...full, albumId: null })).not.toContain("goToAlbum");
  });

  it("hides remove outside an own playlist", () => {
    expect(keys(full)).not.toContain("removeFromPlaylist");
  });

  it("always offers credits", () => {
    expect(keys({ ...full, artists: [], album: null, albumId: null, coverUrl: null })).toEqual([
      "credits",
      "report",
    ]);
  });

  it("always offers report a problem, last", () => {
    const bare = { ...full, artists: [], album: null, albumId: null, coverUrl: null };
    for (const [track, ctx] of [
      [full, { liked: false, ownPlaylistId: "p1", aiActive: false }],
      [bare, { liked: false, ownPlaylistId: null, aiActive: false }],
      [full, { liked: true, ownPlaylistId: null, aiActive: false }],
    ] as const) {
      expect(keys(track, ctx).at(-1)).toBe("report");
    }
  });
});
