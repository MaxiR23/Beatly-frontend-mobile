// packages/core/test/services/playlists.test.ts
//
// Tests for the playlists service.
//
// Tested:
// - listPlaylists returns the first page of the caller's playlists
// - Returns an empty first page as a success when the caller has none
// - Surfaces upstream_error as an api failure
// - Fails with a timeout, network or schema outcome
// - Sends the cursor and returns the second page
// - Drops a stale cursor and returns the first page on invalid_cursor
// - createPlaylist posts the title, description and is_public and returns the playlist
// - Omits description when it is not given
// - Surfaces invalid_request as an api failure
// - Fails with a timeout, network or schema outcome
// - getPlaylist returns a playlist with its mosaic, total count and duration
// - getLikedPlaylist returns the liked playlist without a mosaic
// - getPlaylist returns an empty playlist with zero count and duration as a success
// - getPlaylist surfaces playlist_not_found, times out, fails on network and on schema, and encodes the id
// - listPlaylistTracks returns the first page of a playlist's tracks and an empty first page as a success
// - listPlaylistTracks surfaces playlist_not_found, fails with a timeout, network or schema outcome
// - listPlaylistTracks sends the cursor and drops a stale cursor on invalid_cursor
// - getLikedPlaylist returns the liked playlist, also with zero count and duration
// - getLikedPlaylist fails with a timeout, network or schema outcome
// - listLikedTracks returns the first page and an empty first page as a success
// - listLikedTracks fails with a timeout, network or schema outcome
// - listLikedTracks sends the cursor and drops a stale cursor on invalid_cursor
// - listPlaylistsWithTrack returns the ids of the playlists that hold a track, or [] when none
// - addTrackToPlaylist posts the whole body, counts track_already_in_playlist as added and surfaces other reasons
// - createAiPlaylist posts source ai, the cover and the found songs as tracks in one request, surfaces order_key_conflict and fails with a timeout, network or schema outcome
// - A playlist reads its source and cover, and fails the schema without a cover or with an unknown source
// - createPlaylistWithTrack creates then adds, and stops after a failed create
// - removeTrackFromPlaylist deletes the track, also when it was not there
// - moveTrack posts the 1-based positions, surfaces its listed reasons and fails with a timeout, network or schema outcome
// - createTrackEditor sends moves with 1-based positions, removes, one at a time in order, drops the rest after a failure until reset, and reports what it sent
// - updatePlaylist patches only the given fields, clears the description with null, surfaces playlist_not_found and fails with a timeout, network or schema outcome
// - deletePlaylist deletes the playlist, counts playlist_not_found as deleted, surfaces other reasons and fails with a timeout, network or schema outcome
// - addTrackInputOf maps a playable track with every artist and returns null when it lacks a field or a first artist id
// - addTrackToPlaylist sends every artist, a secondary with id null included
//
// What is covered:
// - Happy path, expected empty state, api failure, transport failure, pagination, creation, detail, tracks, membership, add, remove, edit and delete
//
// Run with: pnpm --filter @beatly/core test -- playlists
//
// SEE: packages/core/src/services/playlists.ts

import { afterEach, describe, expect, it, vi } from "vitest";

import { createHttpClient, DEFAULT_TIMEOUT_MS } from "../../src/http/client.ts";
import {
  addTrackInputOf,
  createPlaylistsService,
  createTrackEditor,
  type AddTrackInput,
} from "../../src/services/playlists.ts";
import type { PlayableTrack } from "../../src/services/playback.ts";
import { createFakeAuth } from "../fakes/auth.ts";
import { createFakeHttp, never, type Handler } from "../fakes/http.ts";
import { tiers } from "../fakes/images.ts";
import { createFakeLog } from "../fakes/log.ts";

const BASE_URL = "test://api";

const withCover = {
  id: "p1",
  owner_id: "u1",
  title: "Road trip",
  description: "Windows down",
  is_public: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
  thumbnail_urls: ["test://img/1", "test://img/2", "test://img/3", "test://img/4"],
  mosaic: [tiers("1"), tiers("2"), tiers("3"), tiers("4")],
  source: "user",
  cover: null,
};
const withoutCover = {
  ...withCover,
  id: "p2",
  title: "Empty one",
  description: null,
  thumbnail_urls: [],
  mosaic: [],
};

function pageBody(items: unknown[], page: Record<string, unknown>) {
  return { ok: true, data: { items, page } };
}

const created = {
  id: "p9",
  owner_id: "u1",
  title: "New one",
  description: "Fresh",
  is_public: true,
  created_at: "2026-02-01T00:00:00Z",
  updated_at: "2026-02-01T00:00:00Z",
  source: "user",
  cover: null,
};

function setup(handler: Handler, post: Handler = never) {
  const http = createFakeHttp({ "GET /playlists": handler, "POST /playlists": post }, BASE_URL);
  const client = createHttpClient({
    http: http.port,
    auth: createFakeAuth().port,
    log: createFakeLog().port,
    baseUrl: BASE_URL,
  });
  return { service: createPlaylistsService(client), http };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("listPlaylists", () => {
  it("returns the first page of the caller's playlists", async () => {
    const page = { limit: 50, next_cursor: "c1", has_more: true, total: 2 };
    const { service, http } = setup(() => ({
      headers: { "cache-control": "private, no-cache" },
      body: pageBody([withCover, withoutCover], page),
    }));
    expect(await service.listPlaylists(null)).toEqual({
      kind: "success",
      maxAgeSeconds: 0,
      data: { items: [withCover, withoutCover], page, restartedFromFirstPage: false },
    });
    expect(http.requests).toHaveLength(1);
    expect(http.requests[0]?.url).toBe("test://api/playlists");
  });

  it("returns an empty first page as a success when the caller has none", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 0 };
    const { service } = setup(() => ({ body: pageBody([], page) }));
    const outcome = await service.listPlaylists(null);
    expect(outcome.kind).toBe("success");
    expect(outcome.kind === "success" && outcome.data.items).toEqual([]);
    expect(outcome.kind === "success" && outcome.data.page).toEqual(page);
  });

  it("surfaces upstream_error as an api failure", async () => {
    const { service } = setup(() => ({
      status: 502,
      body: { ok: false, reason: "upstream_error" },
    }));
    expect(await service.listPlaylists(null)).toEqual({
      kind: "api_failure",
      reason: "upstream_error",
    });
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setup(never);
    const pending = service.listPlaylists(null);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setup(() => Promise.reject(new Error("offline")));
    expect(await service.listPlaylists(null)).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when thumbnail_urls is null", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 1 };
    const { service } = setup(() => ({
      body: pageBody([{ ...withCover, thumbnail_urls: null }], page),
    }));
    expect(await service.listPlaylists(null)).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });

  it("sends the cursor and returns the second page", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 2 };
    const { service, http } = setup(() => ({ body: pageBody([withoutCover], page) }));
    const outcome = await service.listPlaylists("c1");
    expect(http.requests[0]?.url).toContain("cursor=c1");
    expect(outcome.kind === "success" && outcome.data.items).toEqual([withoutCover]);
    expect(outcome.kind === "success" && outcome.data.restartedFromFirstPage).toBe(false);
  });

  it("drops a stale cursor and returns the first page on invalid_cursor", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 1 };
    const { service, http } = setup((req) =>
      req.query.cursor === undefined
        ? { body: pageBody([withCover], page) }
        : { status: 422, body: { ok: false, reason: "invalid_cursor" } },
    );
    const outcome = await service.listPlaylists("stale");
    expect(http.requests).toHaveLength(2);
    expect(http.requests[1]?.url).not.toContain("cursor");
    expect(outcome.kind === "success" && outcome.data.items).toEqual([withCover]);
    expect(outcome.kind === "success" && outcome.data.restartedFromFirstPage).toBe(true);
  });
});

describe("createPlaylist", () => {
  it("posts the title, description and is_public and returns the created playlist", async () => {
    const { service, http } = setup(never, () => ({
      headers: { "cache-control": "private, no-cache" },
      body: { ok: true, data: created },
    }));
    const outcome = await service.createPlaylist({
      title: "New one",
      description: "Fresh",
      is_public: true,
    });
    expect(outcome).toEqual({ kind: "success", maxAgeSeconds: 0, data: created });
    expect(http.requests[0]?.method).toBe("POST");
    expect(http.requests[0]?.url).toBe("test://api/playlists");
    expect(http.requests[0]?.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(http.requests[0]?.body ?? "")).toEqual({
      title: "New one",
      description: "Fresh",
      is_public: true,
    });
  });

  it("omits description when it is not given", async () => {
    const { service, http } = setup(never, () => ({ body: { ok: true, data: created } }));
    await service.createPlaylist({ title: "New one", is_public: false });
    expect(JSON.parse(http.requests[0]?.body ?? "")).toEqual({
      title: "New one",
      is_public: false,
    });
  });

  it("surfaces invalid_request as an api failure", async () => {
    const { service } = setup(never, () => ({
      status: 422,
      body: { ok: false, reason: "invalid_request" },
    }));
    expect(await service.createPlaylist({ title: "", is_public: false })).toEqual({
      kind: "api_failure",
      reason: "invalid_request",
    });
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setup(never, never);
    const pending = service.createPlaylist({ title: "x", is_public: false });
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setup(never, () => Promise.reject(new Error("offline")));
    expect(await service.createPlaylist({ title: "x", is_public: false })).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when the created playlist has no owner_id", async () => {
    const withoutOwner: Record<string, unknown> = { ...created };
    delete withoutOwner.owner_id;
    const { service } = setup(never, () => ({ body: { ok: true, data: withoutOwner } }));
    expect(await service.createPlaylist({ title: "x", is_public: false })).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });
});

const aiSong = (n: number) => ({
  track_id: `t${String(n)}`,
  title: `Song ${String(n)}`,
  artists: [
    { id: "ar1", name: "Artist" },
    { id: null, name: "Guest" },
  ],
  album: "Album",
  album_id: "al1",
  duration_seconds: 200,
  thumbnail_url: `test://img/t${String(n)}`,
  image: tiers(`t${String(n)}`),
});
const aiCreated = {
  ...created,
  title: "Night drive",
  description: null,
  is_public: false,
  source: "ai",
  cover: { family: "noche", hue: 5 },
};
const aiInput = {
  title: "Night drive",
  cover: { family: "noche", hue: 5 },
  songs: [aiSong(1), aiSong(2)],
} as const;

describe("createAiPlaylist", () => {
  it("posts title, is_public false, source ai, the cover and the found songs as tracks, and returns the playlist with its cover", async () => {
    const { service, http } = setup(never, () => ({ body: { ok: true, data: aiCreated } }));
    const outcome = await service.createAiPlaylist(aiInput);
    expect(outcome).toEqual({ kind: "success", maxAgeSeconds: 0, data: aiCreated });
    expect(http.requests).toHaveLength(1);
    expect(http.requests[0]?.url).toBe("test://api/playlists");
    expect(JSON.parse(http.requests[0]?.body ?? "")).toEqual({
      title: "Night drive",
      is_public: false,
      source: "ai",
      cover: { family: "noche", hue: 5 },
      tracks: [1, 2].map((n) => ({
        track_id: `t${String(n)}`,
        title: `Song ${String(n)}`,
        artists: [
          { id: "ar1", name: "Artist" },
          { id: null, name: "Guest" },
        ],
        album: "Album",
        album_id: "al1",
        thumbnail_url: `test://img/t${String(n)}`,
        duration_seconds: 200,
      })),
    });
  });

  it("surfaces order_key_conflict as an api failure", async () => {
    const { service } = setup(never, () => ({
      status: 409,
      body: { ok: false, reason: "order_key_conflict" },
    }));
    expect(await service.createAiPlaylist(aiInput)).toEqual({
      kind: "api_failure",
      reason: "order_key_conflict",
    });
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setup(never, never);
    const pending = service.createAiPlaylist(aiInput);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setup(never, () => Promise.reject(new Error("offline")));
    expect(await service.createAiPlaylist(aiInput)).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when the created playlist has no cover key", async () => {
    const withoutCoverKey: Record<string, unknown> = { ...aiCreated };
    delete withoutCoverKey.cover;
    const { service } = setup(never, () => ({ body: { ok: true, data: withoutCoverKey } }));
    expect(await service.createAiPlaylist(aiInput)).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });
});

describe("playlist source and cover", () => {
  it("a listed AI playlist carries its source and cover", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 1 };
    const ai = { ...withCover, source: "ai", cover: { family: "calma", hue: -10 } };
    const { service } = setup(() => ({ body: pageBody([ai], page) }));
    const outcome = await service.listPlaylists(null);
    expect(outcome.kind === "success" && outcome.data.items).toEqual([ai]);
  });

  it("fails with a schema outcome when a listed playlist has no cover", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 1 };
    const broken: Record<string, unknown> = { ...withCover };
    delete broken.cover;
    const { service } = setup(() => ({ body: pageBody([broken], page) }));
    expect(await service.listPlaylists(null)).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });

  it("a detail with a source outside user and ai fails with a schema outcome", async () => {
    const { service } = setupDetail("/playlists/p1", () => ({
      body: { ok: true, data: { ...detail, source: "robot" } },
    }));
    expect(await service.getPlaylist("p1")).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });

  it("a detail reads an AI source and its cover", async () => {
    const ai = { ...detail, source: "ai", cover: { family: "verano", hue: 0 } };
    const { service } = setupDetail("/playlists/p1", () => ({ body: { ok: true, data: ai } }));
    const outcome = await service.getPlaylist("p1");
    expect(outcome.kind === "success" && outcome.data.source).toBe("ai");
    expect(outcome.kind === "success" && outcome.data.cover).toEqual({ family: "verano", hue: 0 });
  });
});

function setupDetail(route: string, handler: Handler) {
  const http = createFakeHttp({ [`GET ${route}`]: handler }, BASE_URL);
  const client = createHttpClient({
    http: http.port,
    auth: createFakeAuth().port,
    log: createFakeLog().port,
    baseUrl: BASE_URL,
  });
  return { service: createPlaylistsService(client), http };
}

const detail: Record<string, unknown> = {
  ...withCover,
  total_count: 2,
  total_duration_seconds: 4440,
};
const likedDetail = {
  owner_id: withCover.owner_id,
  is_public: withCover.is_public,
  created_at: withCover.created_at,
  updated_at: withCover.updated_at,
  id: "liked",
  title: "liked",
  description: null,
  total_count: 0,
  total_duration_seconds: 0,
  source: "user",
  cover: null,
};
const track = {
  track_id: "t1",
  title: "First Song",
  artists: [{ id: "ar1", name: "Daft Punk" }],
  album: "Discovery",
  album_id: "al1",
  duration_seconds: 248,
  thumbnail_url: "test://img/t1",
  image: tiers("t1"),
  position: 1,
};
const notFound = () => ({ status: 404, body: { ok: false, reason: "playlist_not_found" } });

describe("getPlaylist", () => {
  const route = "/playlists/p1";

  it("returns a playlist with its total count and duration", async () => {
    const { service, http } = setupDetail(route, () => ({
      headers: { "cache-control": "private, no-cache" },
      body: { ok: true, data: detail },
    }));
    expect(await service.getPlaylist("p1")).toEqual({
      kind: "success",
      maxAgeSeconds: 0,
      data: detail,
    });
    expect(http.requests[0]?.url).toBe("test://api/playlists/p1");
  });

  it("returns an empty playlist with zero count and duration as a success", async () => {
    const empty = {
      ...detail,
      thumbnail_urls: [],
      mosaic: [],
      total_count: 0,
      total_duration_seconds: 0,
    };
    const { service } = setupDetail(route, () => ({ body: { ok: true, data: empty } }));
    const outcome = await service.getPlaylist("p1");
    expect(outcome.kind === "success" && outcome.data.thumbnail_urls).toEqual([]);
    expect(outcome.kind === "success" && outcome.data.total_count).toBe(0);
    expect(outcome.kind === "success" && outcome.data.total_duration_seconds).toBe(0);
  });

  it("surfaces playlist_not_found as an api failure", async () => {
    const { service } = setupDetail(route, notFound);
    expect(await service.getPlaylist("p1")).toEqual({
      kind: "api_failure",
      reason: "playlist_not_found",
    });
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setupDetail(route, never);
    const pending = service.getPlaylist("p1");
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setupDetail(route, () => Promise.reject(new Error("offline")));
    expect(await service.getPlaylist("p1")).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when total_count is missing", async () => {
    const broken = { ...detail };
    delete broken.total_count;
    const { service } = setupDetail(route, () => ({ body: { ok: true, data: broken } }));
    expect(await service.getPlaylist("p1")).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });

  it("fails with a schema outcome when thumbnail_urls is missing", async () => {
    const broken = { ...detail };
    delete broken.thumbnail_urls;
    const { service } = setupDetail(route, () => ({ body: { ok: true, data: broken } }));
    expect(await service.getPlaylist("p1")).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });

  it("encodes the playlist id in the path", async () => {
    const { service, http } = setupDetail("/playlists/a%2Fb", () => ({
      body: { ok: true, data: detail },
    }));
    await service.getPlaylist("a/b");
    expect(http.requests[0]?.url).toBe("test://api/playlists/a%2Fb");
  });
});

describe("listPlaylistTracks", () => {
  const route = "/playlists/p1/tracks";

  it("returns the first page of a playlist's tracks", async () => {
    const page = { limit: 50, next_cursor: "c1", has_more: true, total: 2 };
    const { service, http } = setupDetail(route, () => ({
      body: pageBody([track], page),
    }));
    expect(await service.listPlaylistTracks("p1", null)).toEqual({
      kind: "success",
      maxAgeSeconds: 0,
      data: { items: [track], page, restartedFromFirstPage: false },
    });
    expect(http.requests[0]?.url).toBe("test://api/playlists/p1/tracks");
  });

  it("returns an empty first page as a success when the playlist has no tracks", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 0 };
    const { service } = setupDetail(route, () => ({ body: pageBody([], page) }));
    const outcome = await service.listPlaylistTracks("p1", null);
    expect(outcome.kind === "success" && outcome.data.items).toEqual([]);
    expect(outcome.kind === "success" && outcome.data.page).toEqual(page);
  });

  it("surfaces playlist_not_found as an api failure", async () => {
    const { service } = setupDetail(route, notFound);
    expect(await service.listPlaylistTracks("p1", null)).toEqual({
      kind: "api_failure",
      reason: "playlist_not_found",
    });
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setupDetail(route, never);
    const pending = service.listPlaylistTracks("p1", null);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setupDetail(route, () => Promise.reject(new Error("offline")));
    expect(await service.listPlaylistTracks("p1", null)).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when a track has a null thumbnail_url", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 1 };
    const { service } = setupDetail(route, () => ({
      body: pageBody([{ ...track, thumbnail_url: null }], page),
    }));
    expect(await service.listPlaylistTracks("p1", null)).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });

  it("sends the cursor and returns the second page", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 2 };
    const second = { ...track, track_id: "t2", position: 2 };
    const { service, http } = setupDetail(route, () => ({ body: pageBody([second], page) }));
    const outcome = await service.listPlaylistTracks("p1", "c1");
    expect(http.requests[0]?.url).toContain("cursor=c1");
    expect(outcome.kind === "success" && outcome.data.items).toEqual([second]);
  });

  it("drops a stale cursor and returns the first page on invalid_cursor", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 1 };
    const { service, http } = setupDetail(route, (req) =>
      req.query.cursor === undefined
        ? { body: pageBody([track], page) }
        : { status: 422, body: { ok: false, reason: "invalid_cursor" } },
    );
    const outcome = await service.listPlaylistTracks("p1", "stale");
    expect(http.requests).toHaveLength(2);
    expect(outcome.kind === "success" && outcome.data.items).toEqual([track]);
    expect(outcome.kind === "success" && outcome.data.restartedFromFirstPage).toBe(true);
  });
});

describe("getLikedPlaylist", () => {
  const route = "/playlists/liked";

  it("returns the liked playlist, without thumbnail_urls, with its total count and duration", async () => {
    const liked = { ...likedDetail, total_count: 3, total_duration_seconds: 600 };
    const { service, http } = setupDetail(route, () => ({ body: { ok: true, data: liked } }));
    expect(await service.getLikedPlaylist()).toEqual({
      kind: "success",
      maxAgeSeconds: 0,
      data: liked,
    });
    expect(http.requests[0]?.url).toBe("test://api/playlists/liked");
    const outcome = await service.getLikedPlaylist();
    expect(outcome.kind === "success" && "thumbnail_urls" in outcome.data).toBe(false);
  });

  it("returns the liked playlist with zero count and duration as a success when there are no likes", async () => {
    const { service } = setupDetail(route, () => ({ body: { ok: true, data: likedDetail } }));
    const outcome = await service.getLikedPlaylist();
    expect(outcome.kind === "success" && outcome.data.total_count).toBe(0);
    expect(outcome.kind === "success" && outcome.data.total_duration_seconds).toBe(0);
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setupDetail(route, never);
    const pending = service.getLikedPlaylist();
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setupDetail(route, () => Promise.reject(new Error("offline")));
    expect(await service.getLikedPlaylist()).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when total_duration_seconds is null", async () => {
    const { service } = setupDetail(route, () => ({
      body: { ok: true, data: { ...likedDetail, total_duration_seconds: null } },
    }));
    expect(await service.getLikedPlaylist()).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });
});

describe("listLikedTracks", () => {
  const route = "/playlists/liked/tracks";

  it("returns the first page of liked tracks", async () => {
    const page = { limit: 50, next_cursor: "c1", has_more: true, total: 2 };
    const { service, http } = setupDetail(route, () => ({ body: pageBody([track], page) }));
    expect(await service.listLikedTracks(null)).toEqual({
      kind: "success",
      maxAgeSeconds: 0,
      data: { items: [track], page, restartedFromFirstPage: false },
    });
    expect(http.requests[0]?.url).toBe("test://api/playlists/liked/tracks");
  });

  it("returns an empty first page as a success when there are no likes", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 0 };
    const { service } = setupDetail(route, () => ({ body: pageBody([], page) }));
    const outcome = await service.listLikedTracks(null);
    expect(outcome.kind === "success" && outcome.data.items).toEqual([]);
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setupDetail(route, never);
    const pending = service.listLikedTracks(null);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setupDetail(route, () => Promise.reject(new Error("offline")));
    expect(await service.listLikedTracks(null)).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when a track has no position", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 1 };
    const broken: Record<string, unknown> = { ...track };
    delete broken.position;
    const { service } = setupDetail(route, () => ({ body: pageBody([broken], page) }));
    expect(await service.listLikedTracks(null)).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });

  it("sends the cursor and returns the second page", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 2 };
    const second = { ...track, track_id: "t2", position: 2 };
    const { service, http } = setupDetail(route, () => ({ body: pageBody([second], page) }));
    const outcome = await service.listLikedTracks("c1");
    expect(http.requests[0]?.url).toContain("cursor=c1");
    expect(outcome.kind === "success" && outcome.data.items).toEqual([second]);
  });

  it("drops a stale cursor and returns the first page on invalid_cursor", async () => {
    const page = { limit: 50, next_cursor: null, has_more: false, total: 1 };
    const { service, http } = setupDetail(route, (req) =>
      req.query.cursor === undefined
        ? { body: pageBody([track], page) }
        : { status: 422, body: { ok: false, reason: "invalid_cursor" } },
    );
    const outcome = await service.listLikedTracks("stale");
    expect(http.requests).toHaveLength(2);
    expect(outcome.kind === "success" && outcome.data.restartedFromFirstPage).toBe(true);
  });
});

function setupRoutes(handlers: Record<string, Handler>) {
  const http = createFakeHttp(handlers, BASE_URL);
  const client = createHttpClient({
    http: http.port,
    auth: createFakeAuth().port,
    log: createFakeLog().port,
    baseUrl: BASE_URL,
  });
  return { service: createPlaylistsService(client), http };
}

const failureOf = (status: number, reason: string) => () => ({
  status,
  body: { ok: false, reason },
});

const addInput: AddTrackInput = {
  track_id: "t 1",
  title: "Song",
  artists: [{ id: "ar1", name: "Artist" }],
  album: "Album",
  album_id: "al1",
  thumbnail_url: "test://img/t1",
  duration_seconds: 200,
};
const addedTrack = {
  track_id: "t 1",
  title: "Song",
  artists: [{ id: "ar1", name: "Artist" }],
  album: "Album",
  album_id: "al1",
  duration_seconds: 200,
  thumbnail_url: "test://img/t1",
  image: tiers("t1"),
  position: 3,
};

describe("listPlaylistsWithTrack", () => {
  const route = "GET /playlists/owned-with-track/t%201";

  it("returns the ids of the caller's playlists that hold the track", async () => {
    const { service, http } = setupRoutes({
      [route]: () => ({
        headers: { "cache-control": "private, no-cache" },
        body: { ok: true, data: { playlist_ids: ["p1", "p2"] } },
      }),
    });
    expect(await service.listPlaylistsWithTrack("t 1")).toEqual({
      kind: "success",
      data: { playlist_ids: ["p1", "p2"] },
      maxAgeSeconds: 0,
    });
    expect(http.requests[0]?.url).toBe("test://api/playlists/owned-with-track/t%201");
  });

  it("returns playlist_ids [] as a success when the track is in none", async () => {
    const { service } = setupRoutes({
      [route]: () => ({ body: { ok: true, data: { playlist_ids: [] } } }),
    });
    expect(await service.listPlaylistsWithTrack("t 1")).toEqual({
      kind: "success",
      data: { playlist_ids: [] },
      maxAgeSeconds: 0,
    });
  });

  it("surfaces upstream_error as an api failure", async () => {
    const { service } = setupRoutes({ [route]: failureOf(502, "upstream_error") });
    expect(await service.listPlaylistsWithTrack("t 1")).toEqual({
      kind: "api_failure",
      reason: "upstream_error",
    });
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setupRoutes({ [route]: never });
    const pending = service.listPlaylistsWithTrack("t 1");
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setupRoutes({ [route]: () => Promise.reject(new Error("offline")) });
    expect(await service.listPlaylistsWithTrack("t 1")).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when playlist_ids is null", async () => {
    const { service } = setupRoutes({
      [route]: () => ({ body: { ok: true, data: { playlist_ids: null } } }),
    });
    expect(await service.listPlaylistsWithTrack("t 1")).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });
});

describe("addTrackToPlaylist", () => {
  const route = "POST /playlists/p%201/tracks";

  it("posts the whole body and returns alreadyThere false", async () => {
    const { service, http } = setupRoutes({
      [route]: () => ({ status: 201, body: { ok: true, data: addedTrack } }),
    });
    expect(await service.addTrackToPlaylist("p 1", addInput)).toEqual({
      kind: "success",
      data: { alreadyThere: false },
      maxAgeSeconds: 0,
    });
    expect(http.requests[0]?.method).toBe("POST");
    expect(http.requests[0]?.url).toBe("test://api/playlists/p%201/tracks");
    expect(JSON.parse(http.requests[0]?.body ?? "null")).toEqual(addInput);
  });

  it("sends every artist, a secondary with id null included", async () => {
    const two = [
      { id: "ar1", name: "Artist" },
      { id: null, name: "Guest" },
    ];
    const { service, http } = setupRoutes({
      [route]: () => ({ status: 201, body: { ok: true, data: { ...addedTrack, artists: two } } }),
    });
    expect(await service.addTrackToPlaylist("p 1", { ...addInput, artists: two })).toEqual({
      kind: "success",
      data: { alreadyThere: false },
      maxAgeSeconds: 0,
    });
    expect(JSON.parse(http.requests[0]?.body ?? "null")).toMatchObject({ artists: two });
  });

  it("treats track_already_in_playlist as added", async () => {
    const { service } = setupRoutes({ [route]: failureOf(409, "track_already_in_playlist") });
    expect(await service.addTrackToPlaylist("p 1", addInput)).toEqual({
      kind: "success",
      data: { alreadyThere: true },
      maxAgeSeconds: 0,
    });
  });

  it("surfaces playlist_not_found as an api failure", async () => {
    const { service } = setupRoutes({ [route]: failureOf(404, "playlist_not_found") });
    expect(await service.addTrackToPlaylist("p 1", addInput)).toEqual({
      kind: "api_failure",
      reason: "playlist_not_found",
    });
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setupRoutes({ [route]: never });
    const pending = service.addTrackToPlaylist("p 1", addInput);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setupRoutes({ [route]: () => Promise.reject(new Error("offline")) });
    expect(await service.addTrackToPlaylist("p 1", addInput)).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when the response has no position", async () => {
    const { service } = setupRoutes({
      [route]: () => ({ body: { ok: true, data: { ...addedTrack, position: undefined } } }),
    });
    expect(await service.addTrackToPlaylist("p 1", addInput)).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });
});

describe("createPlaylistWithTrack", () => {
  it("creates the playlist, then adds the track to it", async () => {
    const { service, http } = setupRoutes({
      "POST /playlists": () => ({ status: 201, body: { ok: true, data: created } }),
      "POST /playlists/p9/tracks": () => ({ status: 201, body: { ok: true, data: addedTrack } }),
    });
    expect(await service.createPlaylistWithTrack("New one", addInput)).toEqual({
      kind: "success",
      data: { playlist: created },
      maxAgeSeconds: 0,
    });
    expect(http.requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      "POST test://api/playlists",
      "POST test://api/playlists/p9/tracks",
    ]);
    expect(JSON.parse(http.requests[0]?.body ?? "null")).toEqual({
      title: "New one",
      is_public: false,
    });
  });

  it("returns invalid_request from the create and sends no add", async () => {
    const { service, http } = setupRoutes({
      "POST /playlists": failureOf(422, "invalid_request"),
    });
    expect(await service.createPlaylistWithTrack("", addInput)).toEqual({
      kind: "api_failure",
      reason: "invalid_request",
    });
    expect(http.requests).toHaveLength(1);
  });

  it("returns the add's failure after the playlist was created", async () => {
    const { service, http } = setupRoutes({
      "POST /playlists": () => ({ status: 201, body: { ok: true, data: created } }),
      "POST /playlists/p9/tracks": failureOf(502, "upstream_error"),
    });
    expect(await service.createPlaylistWithTrack("New one", addInput)).toEqual({
      kind: "api_failure",
      reason: "upstream_error",
    });
    expect(http.requests).toHaveLength(2);
  });

  it("fails with a timeout outcome on the create", async () => {
    vi.useFakeTimers();
    const { service } = setupRoutes({ "POST /playlists": never });
    const pending = service.createPlaylistWithTrack("New one", addInput);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome on the add", async () => {
    const { service } = setupRoutes({
      "POST /playlists": () => ({ status: 201, body: { ok: true, data: created } }),
      "POST /playlists/p9/tracks": () => Promise.reject(new Error("offline")),
    });
    expect(await service.createPlaylistWithTrack("New one", addInput)).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });
});

describe("removeTrackFromPlaylist", () => {
  const route = "DELETE /playlists/p%201/tracks/t%201";

  it("deletes the track and succeeds with data null", async () => {
    const { service, http } = setupRoutes({
      [route]: () => ({ body: { ok: true, data: null } }),
    });
    expect(await service.removeTrackFromPlaylist("p 1", "t 1")).toEqual({
      kind: "success",
      data: null,
      maxAgeSeconds: 0,
    });
    expect(http.requests[0]?.method).toBe("DELETE");
    expect(http.requests[0]?.url).toBe("test://api/playlists/p%201/tracks/t%201");
  });

  it("succeeds the same way when the track is not in the playlist", async () => {
    const { service } = setupRoutes({
      [route]: () => ({ body: { ok: true, data: null } }),
    });
    const outcome = await service.removeTrackFromPlaylist("p 1", "t 1");
    expect(outcome.kind).toBe("success");
  });

  it("surfaces playlist_not_found as an api failure", async () => {
    const { service } = setupRoutes({ [route]: failureOf(404, "playlist_not_found") });
    expect(await service.removeTrackFromPlaylist("p 1", "t 1")).toEqual({
      kind: "api_failure",
      reason: "playlist_not_found",
    });
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setupRoutes({ [route]: never });
    const pending = service.removeTrackFromPlaylist("p 1", "t 1");
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setupRoutes({ [route]: () => Promise.reject(new Error("offline")) });
    expect(await service.removeTrackFromPlaylist("p 1", "t 1")).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when data is an object", async () => {
    const { service } = setupRoutes({
      [route]: () => ({ body: { ok: true, data: { removed: true } } }),
    });
    expect(await service.removeTrackFromPlaylist("p 1", "t 1")).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });
});

describe("moveTrack", () => {
  const route = "POST /playlists/p%201/move-track";
  const ok = () => ({ body: { ok: true, data: null } });

  it("posts old_position and new_position and succeeds with data null", async () => {
    const { service, http } = setupRoutes({ [route]: ok });
    expect(await service.moveTrack("p 1", 2, 4)).toEqual({
      kind: "success",
      data: null,
      maxAgeSeconds: 0,
    });
    expect(http.requests[0]?.method).toBe("POST");
    expect(http.requests[0]?.url).toBe("test://api/playlists/p%201/move-track");
    expect(http.requests[0]?.body).toBe('{"old_position":2,"new_position":4}');
  });

  it.each([
    [409, "order_key_conflict"],
    [404, "playlist_not_found"],
    [422, "invalid_request"],
  ])("surfaces %i %s as an api failure", async (status, reason) => {
    const { service } = setupRoutes({ [route]: failureOf(status, reason) });
    expect(await service.moveTrack("p 1", 2, 4)).toEqual({ kind: "api_failure", reason });
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setupRoutes({ [route]: never });
    const pending = service.moveTrack("p 1", 2, 4);
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setupRoutes({ [route]: () => Promise.reject(new Error("offline")) });
    expect(await service.moveTrack("p 1", 2, 4)).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when data is an object", async () => {
    const { service } = setupRoutes({
      [route]: () => ({ body: { ok: true, data: { moved: true } } }),
    });
    expect(await service.moveTrack("p 1", 2, 4)).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });
});

describe("createTrackEditor", () => {
  const move = "POST /playlists/p1/move-track";
  const remove = "DELETE /playlists/p1/tracks/t1";
  const ok = () => ({ body: { ok: true, data: null } });
  const bodies = (http: { requests: readonly { body?: string | undefined }[] }) =>
    http.requests.map((request) => request.body);

  async function movePositions(fromIndex: number, toIndex: number) {
    const { service, http } = setupRoutes({ [move]: ok });
    const editor = createTrackEditor(service, "p1");
    const result = await editor.apply({ kind: "move", fromIndex, toIndex });
    expect(result).toEqual({ kind: "saved" });
    expect(http.requests).toHaveLength(1);
    return http.requests[0]?.body;
  }

  it("sends a move down as one move-track with 1-based positions", async () => {
    expect(await movePositions(1, 3)).toBe('{"old_position":2,"new_position":4}');
  });

  it("sends a move up as one move-track with 1-based positions", async () => {
    expect(await movePositions(3, 1)).toBe('{"old_position":4,"new_position":2}');
  });

  it("sends a move to the first place as old n, new 1", async () => {
    expect(await movePositions(4, 0)).toBe('{"old_position":5,"new_position":1}');
  });

  it("sends a move to the last place as old 1, new n", async () => {
    expect(await movePositions(0, 4)).toBe('{"old_position":1,"new_position":5}');
  });

  it("sends nothing for a move to its own index and resolves unchanged", async () => {
    const { service, http } = setupRoutes({});
    const editor = createTrackEditor(service, "p1");
    expect(await editor.apply({ kind: "move", fromIndex: 2, toIndex: 2 })).toEqual({
      kind: "unchanged",
    });
    expect(http.requests).toHaveLength(0);
    expect(await editor.idle()).toEqual({ sent: 0, removed: [] });
  });

  it("sends a remove as one DELETE of the track id", async () => {
    const { service, http } = setupRoutes({ [remove]: ok });
    const editor = createTrackEditor(service, "p1");
    expect(await editor.apply({ kind: "remove", trackId: "t1" })).toEqual({ kind: "saved" });
    expect(http.requests).toHaveLength(1);
    expect(http.requests[0]?.method).toBe("DELETE");
    expect(http.requests[0]?.url).toBe("test://api/playlists/p1/tracks/t1");
  });

  it("sends edits one at a time, in the order applied", async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const { service, http } = setupRoutes({
      [move]: async () => {
        calls += 1;
        if (calls === 1) await held;
        return { body: { ok: true, data: null } };
      },
    });
    const editor = createTrackEditor(service, "p1");
    const first = editor.apply({ kind: "move", fromIndex: 0, toIndex: 2 });
    const second = editor.apply({ kind: "move", fromIndex: 2, toIndex: 1 });
    await vi.waitFor(() => {
      expect(http.requests).toHaveLength(1);
    });
    await Promise.resolve();
    expect(http.requests).toHaveLength(1);
    release();
    expect(await first).toEqual({ kind: "saved" });
    expect(await second).toEqual({ kind: "saved" });
    expect(bodies(http)).toEqual([
      '{"old_position":1,"new_position":3}',
      '{"old_position":3,"new_position":2}',
    ]);
  });

  it("resolves the failing edit failed with its outcome and drops every edit queued behind it", async () => {
    const { service, http } = setupRoutes({ [move]: failureOf(409, "order_key_conflict") });
    const editor = createTrackEditor(service, "p1");
    const first = editor.apply({ kind: "move", fromIndex: 0, toIndex: 2 });
    const second = editor.apply({ kind: "move", fromIndex: 2, toIndex: 1 });
    expect(await first).toEqual({
      kind: "failed",
      failure: { kind: "api_failure", reason: "order_key_conflict" },
    });
    expect(await second).toEqual({ kind: "dropped" });
    expect(http.requests).toHaveLength(1);
  });

  it("fails the same way on a transport failure and sends nothing behind it", async () => {
    const { service, http } = setupRoutes({
      [move]: () => Promise.reject(new Error("offline")),
      [remove]: ok,
    });
    const editor = createTrackEditor(service, "p1");
    const first = editor.apply({ kind: "move", fromIndex: 0, toIndex: 2 });
    const second = editor.apply({ kind: "remove", trackId: "t1" });
    expect(await first).toEqual({
      kind: "failed",
      failure: { kind: "transport_failure", cause: "network" },
    });
    expect(await second).toEqual({ kind: "dropped" });
    expect(http.requests).toHaveLength(1);
  });

  it("drops edits applied after a failure until reset, and sends again after reset", async () => {
    let calls = 0;
    const { service, http } = setupRoutes({
      [move]: () => {
        calls += 1;
        return calls === 1
          ? { status: 409, body: { ok: false, reason: "order_key_conflict" } }
          : { body: { ok: true, data: null } };
      },
    });
    const editor = createTrackEditor(service, "p1");
    expect((await editor.apply({ kind: "move", fromIndex: 0, toIndex: 1 })).kind).toBe("failed");
    expect(await editor.apply({ kind: "move", fromIndex: 1, toIndex: 0 })).toEqual({
      kind: "dropped",
    });
    expect(http.requests).toHaveLength(1);
    editor.reset();
    expect(await editor.apply({ kind: "move", fromIndex: 1, toIndex: 0 })).toEqual({
      kind: "saved",
    });
    expect(http.requests).toHaveLength(2);
  });

  it("idle resolves after the queue settles with the count sent and the removed track ids", async () => {
    const { service } = setupRoutes({ [move]: ok, [remove]: ok });
    const editor = createTrackEditor(service, "p1");
    void editor.apply({ kind: "move", fromIndex: 0, toIndex: 1 });
    void editor.apply({ kind: "remove", trackId: "t1" });
    void editor.apply({ kind: "move", fromIndex: 3, toIndex: 3 });
    expect(await editor.idle()).toEqual({ sent: 2, removed: ["t1"] });
  });
});

describe("updatePlaylist", () => {
  const route = "PATCH /playlists/p%201";
  const updated = (description: string | null) => ({ ...created, description });

  it("patches only the given title and returns the updated playlist", async () => {
    const { service, http } = setupRoutes({
      [route]: () => ({ body: { ok: true, data: updated("Fresh") } }),
    });
    expect(await service.updatePlaylist("p 1", { title: "New one" })).toEqual({
      kind: "success",
      data: created,
      maxAgeSeconds: 0,
    });
    expect(http.requests[0]?.method).toBe("PATCH");
    expect(http.requests[0]?.url).toBe("test://api/playlists/p%201");
    expect(JSON.parse(String(http.requests[0]?.body))).toEqual({ title: "New one" });
  });

  it("sends description null to clear it and returns the playlist with a null description", async () => {
    const { service, http } = setupRoutes({
      [route]: () => ({ body: { ok: true, data: updated(null) } }),
    });
    expect(await service.updatePlaylist("p 1", { description: null })).toEqual({
      kind: "success",
      data: { ...created, description: null },
      maxAgeSeconds: 0,
    });
    expect(JSON.parse(String(http.requests[0]?.body))).toEqual({ description: null });
  });

  it("surfaces playlist_not_found as an api failure", async () => {
    const { service } = setupRoutes({ [route]: failureOf(404, "playlist_not_found") });
    expect(await service.updatePlaylist("p 1", { title: "x" })).toEqual({
      kind: "api_failure",
      reason: "playlist_not_found",
    });
  });

  it("surfaces invalid_request as an api failure", async () => {
    const { service } = setupRoutes({ [route]: failureOf(422, "invalid_request") });
    expect(await service.updatePlaylist("p 1", { title: "x" })).toEqual({
      kind: "api_failure",
      reason: "invalid_request",
    });
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setupRoutes({ [route]: never });
    const pending = service.updatePlaylist("p 1", { title: "x" });
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setupRoutes({ [route]: () => Promise.reject(new Error("offline")) });
    expect(await service.updatePlaylist("p 1", { title: "x" })).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when the updated playlist has no owner_id", async () => {
    const withoutOwner: Record<string, unknown> = { ...created };
    delete withoutOwner.owner_id;
    const { service } = setupRoutes({
      [route]: () => ({ body: { ok: true, data: withoutOwner } }),
    });
    expect(await service.updatePlaylist("p 1", { title: "x" })).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });
});

describe("deletePlaylist", () => {
  const route = "DELETE /playlists/p%201";

  it("deletes the playlist and succeeds with data null", async () => {
    const { service, http } = setupRoutes({
      [route]: () => ({ body: { ok: true, data: null } }),
    });
    expect(await service.deletePlaylist("p 1")).toEqual({
      kind: "success",
      data: null,
      maxAgeSeconds: 0,
    });
    expect(http.requests[0]?.method).toBe("DELETE");
    expect(http.requests[0]?.url).toBe("test://api/playlists/p%201");
  });

  it("counts playlist_not_found as deleted", async () => {
    const { service } = setupRoutes({ [route]: failureOf(404, "playlist_not_found") });
    expect(await service.deletePlaylist("p 1")).toEqual({
      kind: "success",
      data: null,
      maxAgeSeconds: 0,
    });
  });

  it("surfaces upstream_error as an api failure", async () => {
    const { service } = setupRoutes({ [route]: failureOf(502, "upstream_error") });
    expect(await service.deletePlaylist("p 1")).toEqual({
      kind: "api_failure",
      reason: "upstream_error",
    });
  });

  it("fails with a timeout outcome when the API does not answer", async () => {
    vi.useFakeTimers();
    const { service } = setupRoutes({ [route]: never });
    const pending = service.deletePlaylist("p 1");
    await vi.advanceTimersByTimeAsync(DEFAULT_TIMEOUT_MS + 1);
    expect(await pending).toEqual({ kind: "transport_failure", cause: "timeout" });
  });

  it("fails with a network outcome when the request cannot be sent", async () => {
    const { service } = setupRoutes({ [route]: () => Promise.reject(new Error("offline")) });
    expect(await service.deletePlaylist("p 1")).toEqual({
      kind: "transport_failure",
      cause: "network",
    });
  });

  it("fails with a schema outcome when data is an object", async () => {
    const { service } = setupRoutes({
      [route]: () => ({ body: { ok: true, data: { deleted: true } } }),
    });
    expect(await service.deletePlaylist("p 1")).toEqual({
      kind: "transport_failure",
      cause: "schema",
    });
  });
});

describe("addTrackInputOf", () => {
  const playable: PlayableTrack = {
    trackId: "t1",
    title: "Song",
    artists: [
      { id: "ar1", name: "Artist" },
      { id: null, name: "Guest" },
    ],
    album: "Album",
    albumId: "al1",
    coverUrl: "test://img/t1",
    image: tiers("t1"),
    durationSeconds: 200,
  };

  it("maps a full track and keeps every artist, a secondary with id null included", () => {
    expect(addTrackInputOf(playable)).toEqual({
      track_id: "t1",
      title: "Song",
      artists: [
        { id: "ar1", name: "Artist" },
        { id: null, name: "Guest" },
      ],
      album: "Album",
      album_id: "al1",
      thumbnail_url: "test://img/t1",
      duration_seconds: 200,
    });
  });

  it.each([
    ["album", { album: null }],
    ["album id", { albumId: null }],
    ["cover", { coverUrl: null }],
    ["duration", { durationSeconds: null }],
    ["artists", { artists: [] }],
    [
      "a first artist with an id",
      {
        artists: [
          { id: null, name: "Guest" },
          { id: "ar1", name: "Artist" },
        ],
      },
    ],
    [
      "a non-empty first artist id",
      {
        artists: [
          { id: "", name: "Guest" },
          { id: "ar1", name: "Artist" },
        ],
      },
    ],
  ])("returns null without %s", (_name, patch) => {
    expect(addTrackInputOf({ ...playable, ...patch })).toBeNull();
  });
});
