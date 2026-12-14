// packages/core/test/services/aiPlaylistFlow.test.ts
//
// The complete AI playlist flow over fakes: the chat's reply, the resolve and the save.
//
// Tested:
// - aiChat answers a 12 track playlist (fake Claude host), ai.resolveTracks sends those 12 tracks and answers the found songs, playlists.createAiPlaylist saves them
//
// What is covered:
// - The resolve body holds the reply's 12 tracks as artist and title only
// - The create body has source ai, the reply's cover and the found songs as tracks, in order
// - Exactly one request creates the playlist: no bulk add is made
//
// Run with: pnpm --filter @beatly/core test -- aiPlaylistFlow
//
// SEE: packages/core/src/services/ai.ts, packages/core/src/services/playlists.ts

import { describe, expect, it } from "vitest";

import { createHttpClient } from "../../src/http/client.ts";
import { createAiService } from "../../src/services/ai.ts";
import { createAiChatService } from "../../src/services/aiChat.ts";
import { AI_SELECTION_KEY } from "../../src/services/aiKey.ts";
import { createPlaylistsService } from "../../src/services/playlists.ts";
import { createFakeAiKeyStore } from "../fakes/aiKeyStore.ts";
import { createFakeAuth } from "../fakes/auth.ts";
import { createFakeHttp } from "../fakes/http.ts";
import { tiers } from "../fakes/images.ts";
import { createFakeLog } from "../fakes/log.ts";
import { createFakeStorage } from "../fakes/storage.ts";

const BASE_URL = "test://api";

const asked = Array.from({ length: 12 }, (_, i) => ({
  artist: `Artist ${String(i)}`,
  title: `Song ${String(i)}`,
}));
const PLAYLIST = {
  type: "playlist",
  text: null,
  title: "Night drive",
  tracks: asked,
  cover: { family: "noche", hue: 5 },
};
// The catalog finds ten of the twelve.
const found = asked.slice(0, 10).map((track, i) => ({
  track_id: `t${String(i)}`,
  title: track.title,
  artists: [{ id: `ar${String(i)}`, name: track.artist }],
  album: "Album",
  album_id: `al${String(i)}`,
  duration_seconds: 180 + i,
  thumbnail_url: `test://img/t${String(i)}`,
  image: tiers(`t${String(i)}`),
}));

describe("the AI playlist flow", () => {
  it("resolves the reply's tracks, then saves the found songs in one request with source ai and the reply's cover", async () => {
    const aiHost = createFakeHttp(
      {
        "POST /v1/messages": () => ({
          body: {
            content: [{ type: "text", text: JSON.stringify(PLAYLIST) }],
            stop_reason: "end_turn",
          },
        }),
      },
      "https://api.anthropic.com",
    );
    const beatly = createFakeHttp(
      {
        "POST /ai/resolve-tracks": () => ({
          headers: { "cache-control": "no-store" },
          body: { ok: true, data: { found, not_found: 2 } },
        }),
        "POST /playlists": () => ({
          body: {
            ok: true,
            data: {
              id: "p-new",
              owner_id: "u1",
              title: "Night drive",
              description: null,
              is_public: false,
              created_at: "2026-12-14T00:00:00Z",
              updated_at: "2026-12-14T00:00:00Z",
              source: "ai",
              cover: { family: "noche", hue: 5 },
            },
          },
        }),
      },
      BASE_URL,
    );
    const log = createFakeLog();
    const chat = createAiChatService({
      http: aiHost.port,
      store: createFakeAiKeyStore(
        JSON.stringify({ v: 1, provider: "claude", key: "sk-ant-FAKE-not-a-real-key-0000" }),
      ).port,
      storage: createFakeStorage({
        [AI_SELECTION_KEY]: JSON.stringify({
          provider: "claude",
          model: { id: "claude-sonnet-5-5", name: "claude-sonnet-5-5" },
          recommendedId: "claude-sonnet-5-5",
        }),
      }).port,
      log: log.port,
    });
    const client = createHttpClient({
      http: beatly.port,
      auth: createFakeAuth().port,
      log: log.port,
      baseUrl: BASE_URL,
    });
    const ai = createAiService({ client, log: log.port });
    const playlists = createPlaylistsService(client);

    const asking = await chat.ask({ history: [], message: "A night drive mix", context: null });
    if (asking.kind !== "reply" || asking.reply.type !== "playlist") throw new Error("no playlist");
    const { reply } = asking;

    const resolved = await ai.resolveTracks(reply.tracks);
    if (resolved.kind !== "success") throw new Error("resolve failed");
    expect(resolved.data.found).toHaveLength(10);
    expect(resolved.data.not_found).toBe(2);

    const saved = await playlists.createAiPlaylist({
      title: reply.title,
      cover: reply.cover,
      songs: resolved.data.found,
    });
    expect(saved).toMatchObject({
      kind: "success",
      data: { id: "p-new", source: "ai", cover: { family: "noche", hue: 5 } },
    });

    const resolveBody = JSON.parse(beatly.requests[0]?.body ?? "") as { tracks: unknown[] };
    expect(resolveBody).toEqual({ tracks: asked });
    expect(resolveBody.tracks).toHaveLength(12);

    const createBody = JSON.parse(beatly.requests[1]?.body ?? "") as Record<string, unknown>;
    expect(createBody).toMatchObject({
      title: "Night drive",
      is_public: false,
      source: "ai",
      cover: { family: "noche", hue: 5 },
    });
    expect((createBody.tracks as { track_id: string }[]).map((t) => t.track_id)).toEqual(
      found.map((song) => song.track_id),
    );

    // One resolve and one create: no bulk add.
    expect(beatly.requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      "POST test://api/ai/resolve-tracks",
      "POST test://api/playlists",
    ]);
  });
});
