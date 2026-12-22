// packages/core/test/services/aiPlaylistColors.test.ts
//
// Tests for the fill of an AI playlist's missing colors, with the real unsaved store, playback controller and HTTP client over fakes.
//
// Tested:
// - createAiPlaylistColors().fill
//
// What is covered:
// - with data: nothing asked before 1 s, one request with the unique small urls that lack a color, the colors in the store, the current track and the queue
// - retries: only the pending urls after 1, 2 and 4 s, no fifth request, unavailable not asked again
// - expected empty: an unknown playlist, no songs or none missing sends no request
// - api failure and transport failure: one request, no retry, a log without urls, store and queue unchanged, a later fill asks again
// - a second fill during a run sends nothing; a playlist saved during its run keeps every color in the queue; the colors survive a reopen of the store
//
// Run with: pnpm --filter @beatly/core test -- aiPlaylistColors
//
// SEE: packages/core/src/services/aiPlaylistColors.ts

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { migrate } from "../../src/db/migrations.ts";
import type { SearchSong } from "../../src/domain/search.ts";
import { createHttpClient } from "../../src/http/client.ts";
import {
  COLORS_FIRST_ASK_MS,
  createAiPlaylistColors,
} from "../../src/services/aiPlaylistColors.ts";
import { createAiUnsavedPlaylists } from "../../src/services/aiUnsavedPlaylists.ts";
import { createImagesService } from "../../src/services/images.ts";
import { createPlaybackController, type PlayableTrack } from "../../src/services/playback.ts";
import { createFakeAuth } from "../fakes/auth.ts";
import { createFakeDb } from "../fakes/db.ts";
import { createFakeHttp, type Handler } from "../fakes/http.ts";
import { tiers } from "../fakes/images.ts";
import { createFakeLog } from "../fakes/log.ts";
import { createFakePlayer } from "../fakes/player.ts";
import { createFakeStreams } from "../fakes/streams.ts";

const BASE_URL = "test://api";
const ID = "ai-1";

const song = (id: string, image = tiers(id, null)): SearchSong => ({
  track_id: id,
  title: `Song ${id}`,
  artists: [{ id: "ar1", name: "Artist" }],
  album: "Album",
  album_id: "a1",
  duration_seconds: 200,
  thumbnail_url: "",
  image,
});

const playable = (s: SearchSong): PlayableTrack => ({
  trackId: s.track_id,
  title: s.title,
  artists: s.artists,
  album: s.album,
  albumId: s.album_id,
  coverUrl: null,
  image: s.image,
  durationSeconds: s.duration_seconds,
});

const url = (id: string) => tiers(id).small;
const ready = (id: string, color: string) => ({ url: url(id), color, status: "ready" });
const none = (id: string, status: "pending" | "unavailable") => ({
  url: url(id),
  color: null,
  status,
});
const reply = (...colors: unknown[]) => ({ body: { ok: true, data: { colors } } });

async function setup(handler: Handler, songs = [song("t1"), song("t2")]) {
  const http = createFakeHttp({ "POST /images/colors": handler }, BASE_URL);
  const log = createFakeLog();
  const client = createHttpClient({
    http: http.port,
    auth: createFakeAuth().port,
    log: createFakeLog().port,
    baseUrl: BASE_URL,
  });
  const db = createFakeDb();
  const migrated = migrate(db.port, createFakeLog().port);
  const open = () =>
    createAiUnsavedPlaylists({ db: db.port, log: createFakeLog().port, migrated, now: () => 1 });
  const unsaved = open();
  await unsaved.idle();
  const playback = createPlaybackController({
    player: createFakePlayer().port,
    streams: createFakeStreams().resolver,
    log: createFakeLog().port,
    unavailable: { mark: vi.fn() },
  });
  unsaved.put({ id: ID, title: "Night", cover: { family: "noche", hue: 0 }, songs });
  const service = createAiPlaylistColors({
    images: createImagesService(client),
    unsaved,
    playback,
    log: log.port,
  });
  const fill = (id: string, list?: readonly SearchSong[]) => {
    service.fill(id, list);
  };
  const asked = () =>
    http.requests.map((r) => (JSON.parse(r.body ?? "") as { images: string[] }).images);
  const stored = () => unsaved.get(ID)?.songs.map((s) => s.image?.color ?? null);
  const queued = () => playback.getState().queue.map((t) => t.image?.color ?? null);
  const play = () =>
    playback.playList(songs.map(playable), 0, { kind: "ai", id: ID, name: "Night" });
  return { http, log, unsaved, playback, fill, asked, stored, queued, play, open };
}

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("fill", () => {
  it("asks once after 1 s for the unique urls lacking a color and delivers them", async () => {
    const songs = [song("t1"), song("t2"), song("t1"), song("t3", tiers("t3", "#000000"))];
    const s = await setup(() => reply(ready("t1", "#111111"), ready("t2", "#222222")), songs);
    await s.play();
    s.fill(ID);
    await tick(COLORS_FIRST_ASK_MS - 1);
    expect(s.asked()).toEqual([]);
    await tick(1);
    expect(s.asked()).toEqual([[url("t1"), url("t2")]]);
    expect(s.stored()).toEqual(["#111111", "#222222", "#111111", "#000000"]);
    expect(s.queued()).toEqual(["#111111", "#222222", "#111111", "#000000"]);
    expect(s.playback.getState().current?.image?.color).toBe("#111111");
  });

  it("asks again only for the pending urls after 1, 2 and 4 s, then stops", async () => {
    let call = 0;
    const s = await setup(() => {
      call += 1;
      return call === 1
        ? reply(ready("t1", "#111111"), none("t2", "pending"), none("t3", "unavailable"))
        : reply(none("t2", "pending"));
    }, [song("t1"), song("t2"), song("t3")]);
    s.fill(ID);
    await tick(1000);
    for (const [wait, count] of [
      [1000, 2],
      [2000, 3],
      [4000, 4],
    ] as const) {
      await tick(wait - 1);
      expect(s.asked()).toHaveLength(count - 1);
      await tick(1);
      expect(s.asked()).toHaveLength(count);
    }
    await tick(60_000);
    expect(s.asked().slice(1)).toEqual([[url("t2")], [url("t2")], [url("t2")]]);
    expect(s.log.entries.map((e) => e.message)).toEqual(["ai_playlist_colors.still_pending"]);
  });

  it("sends no request for an unknown playlist, no songs or none missing", async () => {
    const s = await setup(() => reply(), [song("t1", tiers("t1", "#111111"))]);
    s.fill(ID);
    s.fill("nope");
    s.fill("other", []);
    await tick(10_000);
    expect(s.asked()).toEqual([]);
  });

  it.each<[string, Handler]>([
    ["api failure", () => ({ status: 429, body: { ok: false, reason: "rate_limited" } })],
    ["transport failure", () => Promise.reject(new Error("offline"))],
  ])("stops on an %s, logs no url and asks again later", async (_name, handler) => {
    const s = await setup(handler);
    await s.play();
    const before = s.playback.getState();
    s.fill(ID);
    await tick(60_000);
    expect(s.asked()).toHaveLength(1);
    expect(s.log.entries.map((e) => e.message)).toEqual(["ai_playlist_colors.failed"]);
    expect(JSON.stringify(s.log.entries)).not.toContain("test://img");
    expect(s.stored()).toEqual([null, null]);
    expect(s.playback.getState().queue).toBe(before.queue);
    s.fill(ID);
    await tick(1000);
    expect(s.asked()).toHaveLength(2);
  });

  it("sends nothing extra for a second fill during a run", async () => {
    const s = await setup(() => reply(ready("t1", "#111111"), ready("t2", "#222222")));
    s.fill(ID);
    s.fill(ID);
    await tick(10_000);
    expect(s.asked()).toHaveLength(1);
  });

  it("keeps every color in the queue when the playlist is saved during the run", async () => {
    let call = 0;
    const s = await setup(() => {
      call += 1;
      return call === 1
        ? reply(ready("t1", "#111111"), none("t2", "pending"))
        : reply(ready("t2", "#222222"));
    });
    s.fill(ID);
    await tick(1000);
    const songs = [song("t1"), song("t2")];
    s.unsaved.markSaved(ID, "p1");
    await s.playback.playList(songs.map(playable), 0, { kind: "playlist", id: "p1", name: "N" });
    s.fill(ID, songs);
    expect(s.queued()).toEqual(["#111111", null]);
    await tick(1000);
    expect(s.queued()).toEqual(["#111111", "#222222"]);
    expect(s.asked()).toHaveLength(2);
  });

  it("keeps the colors over a reopen of the store", async () => {
    const s = await setup(() => reply(ready("t1", "#111111"), ready("t2", "#222222")));
    s.fill(ID);
    await tick(1000);
    await s.unsaved.idle();
    const reopened = s.open();
    await reopened.idle();
    expect(reopened.get(ID)?.songs.map((x) => x.image?.color)).toEqual(["#111111", "#222222"]);
  });
});
