// apps/mobile/test/queries/usePlaylists.test.tsx
//
// Tests for the playlists query hook.
//
// Tested:
// - usePlaylists
// - useCreatePlaylist
// - useSaveAiPlaylist
// - usePlaylistsWithTrack
// - useAddToPlaylist, useRemoveFromPlaylist, useCreatePlaylistWithTrack
// - useUpdatePlaylist, useDeletePlaylist
// - usePlaylistTrackEditor
//
// What is covered:
// - the first page unwrapped, cache time from Cache-Control
// - creation refetching the library and the playlists, and a rejected creation surfacing its outcome
// - saving an AI playlist invalidating the library and the playlists only, taking the playlist out of the in-memory store, marking under the saved id only the places whose cover was seen (none when none was), swapping the playing ai source to the saved playlist keeping the queue, and a rejected save surfacing its outcome and leaving the store and the source untouched
// - the playlist ids that hold a track, cache time from Cache-Control
// - add and remove invalidating the library, the playlists, that playlist and the membership; create-with-track refreshing them even when the add fails
// - an edit renaming the playback source when it is that playlist, and leaving another source alone
// - edit invalidating the library, the playlists, that playlist's header only and the recents; delete invalidating the library, the playlists and the recents but not the deleted playlist; neither refreshing anything when it fails
// - the track editor sending a move and a remove through the service in order, refreshing the library, the playlists, that playlist and the removed tracks' membership on leave only when something was sent, and reloading the tracks once the queue settles and accepting edits again
//
// Run with: pnpm --filter @beatly/mobile test -- usePlaylists
//
// SEE: apps/mobile/src/queries/usePlaylists.ts

import { AI_COVERS_SEEN_KEY, createHttpClient, createPlaylistsService } from "@beatly/core";
import type { SearchSong } from "@beatly/core";
import type { HttpPort, LibraryEntry, PlaylistListItem } from "@beatly/core";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import type { Core } from "../../src/createCore.ts";
import { OutcomeError } from "../../src/queries/outcomeError.ts";
import { createTestQueryClient } from "../helpers/queryClient.ts";
import { playableOf } from "../../src/screens/player/queue.ts";
import { useLibrary } from "../../src/queries/useLibrary.ts";
import {
  useAddToPlaylist,
  useCreatePlaylist,
  useCreatePlaylistWithTrack,
  useDeletePlaylist,
  usePlaylistTrackEditor,
  usePlaylists,
  usePlaylistsWithTrack,
  useRemoveFromPlaylist,
  useSaveAiPlaylist,
  useUpdatePlaylist,
} from "../../src/queries/usePlaylists.ts";
import {
  createdPlaylistFixture,
  likedEntryFixture,
  makeAuth,
  makeCore,
  makeLog,
  memoryStorage,
  ownPlaylistEntryFixture,
  pageOf,
  playlistFixture,
  Wrapper,
} from "../helpers/core.tsx";

afterEach(() => {
  jest.useRealTimers();
});

const PAGE = { limit: 50, next_cursor: null, has_more: false, total: 1 };

function setup(headers: Record<string, string>) {
  const send = jest.fn<HttpPort["send"]>(() =>
    Promise.resolve({
      status: 200,
      headers,
      body: JSON.stringify({ ok: true, data: { items: [playlistFixture], page: PAGE } }),
    }),
  );
  const auth = makeAuth();
  const log = makeLog();
  const client = createHttpClient({ http: { send }, auth, log, baseUrl: "test://api" });
  const core: Core = { ...makeCore().core, auth, log, playlists: createPlaylistsService(client) };
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Wrapper core={core} client={queryClient}>
      {children}
    </Wrapper>
  );
  return { send, wrapper };
}

async function mountAndSettle(wrapper: ReturnType<typeof setup>["wrapper"]) {
  const rendered = await renderHook(() => usePlaylists(), { wrapper });
  await waitFor(() => {
    expect(rendered.result.current.isFetching).toBe(false);
  });
  return rendered;
}

describe("usePlaylists", () => {
  it("returns the playlists of the first page", async () => {
    const { wrapper } = setup({});
    const { result } = await mountAndSettle(wrapper);
    expect(result.current.data).toEqual([playlistFixture]);
  });

  it("keeps playlists fresh for their Cache-Control max-age", async () => {
    const { send, wrapper } = setup({ "cache-control": "max-age=60" });
    await mountAndSettle(wrapper);
    await mountAndSettle(wrapper);
    expect(send).toHaveBeenCalledTimes(1);
    jest.useFakeTimers({ advanceTimers: true });
    jest.advanceTimersByTime(61_000);
    await mountAndSettle(wrapper);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("treats playlists' private, no-cache as stale", async () => {
    const { send, wrapper } = setup({ "cache-control": "private, no-cache" });
    await mountAndSettle(wrapper);
    await mountAndSettle(wrapper);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("useCreatePlaylist", () => {
  const input = { title: "New one", is_public: false };
  const created: PlaylistListItem = { ...createdPlaylistFixture, thumbnail_urls: [], mosaic: [] };
  const newEntry: LibraryEntry = {
    ...ownPlaylistEntryFixture,
    id: created.id,
    title: created.title,
  };

  function mount(options: Parameters<typeof makeCore>[0]) {
    const ctx = makeCore(options);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core}>{children}</Wrapper>
    );
    return { ctx, wrapper };
  }

  it("refetches the library and the caller's playlists after creating one", async () => {
    const { ctx, wrapper } = mount({
      listLibrary: jest
        .fn<() => ReturnType<typeof ctx.listLibrary>>()
        .mockResolvedValueOnce(pageOf([likedEntryFixture]))
        .mockResolvedValue(pageOf([likedEntryFixture, newEntry])),
      listPlaylists: jest
        .fn<() => ReturnType<typeof ctx.listPlaylists>>()
        .mockResolvedValueOnce(pageOf<PlaylistListItem>([]))
        .mockResolvedValue(pageOf([created])),
    });
    const { result } = await renderHook(
      () => ({ library: useLibrary(), playlists: usePlaylists(), create: useCreatePlaylist() }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.library.data).toEqual([likedEntryFixture]);
      expect(result.current.playlists.data).toEqual([]);
    });
    await act(() => result.current.create.mutateAsync(input));
    await waitFor(() => {
      expect(result.current.library.data).toEqual([likedEntryFixture, newEntry]);
      expect(result.current.playlists.data).toEqual([created]);
    });
    expect(ctx.listLibrary).toHaveBeenCalledTimes(2);
    expect(ctx.listPlaylists).toHaveBeenCalledTimes(2);
    expect(ctx.createPlaylist).toHaveBeenCalledWith(input);
  });

  it("fails with the outcome when the API rejects the playlist", async () => {
    const rejected = { kind: "api_failure", reason: "invalid_request" } as const;
    const { ctx, wrapper } = mount({ createPlaylist: () => Promise.resolve(rejected) });
    const { result } = await renderHook(
      () => ({ library: useLibrary(), playlists: usePlaylists(), create: useCreatePlaylist() }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.library.isFetching).toBe(false);
      expect(result.current.playlists.isFetching).toBe(false);
    });
    await act(() => {
      result.current.create.mutate(input);
    });
    await waitFor(() => {
      expect(result.current.create.isError).toBe(true);
    });
    const error = result.current.create.error;
    expect(error instanceof OutcomeError && error.outcome).toEqual(rejected);
    expect(ctx.listLibrary).toHaveBeenCalledTimes(1);
    expect(ctx.listPlaylists).toHaveBeenCalledTimes(1);
  });
});

describe("useSaveAiPlaylist", () => {
  const input = { title: "Night drive", cover: { family: "noche", hue: 5 }, songs: [] } as const;
  const vars = { unsavedId: "ai-1-2", input } as const;
  const song: SearchSong = {
    track_id: "t1",
    title: "Test Song",
    artists: [{ id: "ar1", name: "Test Artist" }],
    album: "Test Album",
    album_id: "al1",
    duration_seconds: 225,
    thumbnail_url: "test://img/t1",
    image: null,
  };
  const saved = {
    ...createdPlaylistFixture,
    id: "p-ai",
    title: "Night drive",
    source: "ai",
    cover: { family: "noche", hue: 5 },
  } as const;

  it("refetches the library and the playlists, marks the playlist saved in the store and carries over only the seen places", async () => {
    const storage = memoryStorage();
    const ctx = makeCore({
      storage,
      createAiPlaylist: () => Promise.resolve({ kind: "success", data: saved, maxAgeSeconds: 0 }),
    });
    ctx.aiUnsavedPlaylists.put({ id: "ai-1-2", ...input, songs: [song] });
    ctx.aiUnsavedPlaylists.markSeen("ai-1-2", "card");
    await ctx.playback.playList([playableOf(song)], 0, {
      kind: "ai",
      id: "ai-1-2",
      name: "Night drive",
    });
    const before = ctx.playback.getState();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core}>{children}</Wrapper>
    );
    const { result } = await renderHook(
      () => ({ library: useLibrary(), playlists: usePlaylists(), save: useSaveAiPlaylist() }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.library.isFetching).toBe(false);
      expect(result.current.playlists.isFetching).toBe(false);
    });
    await act(() => result.current.save.mutateAsync(vars));
    await waitFor(() => {
      expect(ctx.listLibrary).toHaveBeenCalledTimes(2);
      expect(ctx.listPlaylists).toHaveBeenCalledTimes(2);
    });
    expect(ctx.createAiPlaylist).toHaveBeenCalledWith(input);
    expect(ctx.aiUnsavedPlaylists.get("ai-1-2")).toBeNull();
    expect(ctx.aiUnsavedPlaylists.savedIdOf("ai-1-2")).toBe("p-ai");
    expect(await storage.get(AI_COVERS_SEEN_KEY)).toBe(
      JSON.stringify({ v: 2, card: ["p-ai"], header: [] }),
    );
    const after = ctx.playback.getState();
    expect(after.source).toEqual({ kind: "playlist", id: "p-ai", name: "Night drive" });
    expect(after.queue).toBe(before.queue);
    expect(after.current).toBe(before.current);
    expect(after.status).toBe(before.status);
  });

  it("carries both places to the saved id when both were seen", async () => {
    const storage = memoryStorage();
    const ctx = makeCore({
      storage,
      createAiPlaylist: () => Promise.resolve({ kind: "success", data: saved, maxAgeSeconds: 0 }),
    });
    ctx.aiUnsavedPlaylists.put({ id: "ai-1-2", ...input, songs: [] });
    ctx.aiUnsavedPlaylists.markSeen("ai-1-2", "card");
    ctx.aiUnsavedPlaylists.markSeen("ai-1-2", "header");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core}>{children}</Wrapper>
    );
    const { result } = await renderHook(() => useSaveAiPlaylist(), { wrapper });
    await act(() => result.current.mutateAsync(vars));
    expect(await storage.get(AI_COVERS_SEEN_KEY)).toBe(
      JSON.stringify({ v: 2, card: ["p-ai"], header: ["p-ai"] }),
    );
    expect(ctx.aiUnsavedPlaylists.savedIdOf("ai-1-2")).toBe("p-ai");
  });

  it("writes no seen place when the unsaved cover was never seen", async () => {
    const storage = memoryStorage();
    const ctx = makeCore({
      storage,
      createAiPlaylist: () => Promise.resolve({ kind: "success", data: saved, maxAgeSeconds: 0 }),
    });
    ctx.aiUnsavedPlaylists.put({ id: "ai-1-2", ...input, songs: [] });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core}>{children}</Wrapper>
    );
    const { result } = await renderHook(() => useSaveAiPlaylist(), { wrapper });
    await act(() => result.current.mutateAsync(vars));
    expect(ctx.aiUnsavedPlaylists.get("ai-1-2")).toBeNull();
    expect(await storage.get(AI_COVERS_SEEN_KEY)).toBeNull();
  });

  it("surfaces the outcome of a rejected save and refreshes nothing", async () => {
    const rejected = { kind: "api_failure", reason: "order_key_conflict" } as const;
    const ctx = makeCore({ createAiPlaylist: () => Promise.resolve(rejected) });
    ctx.aiUnsavedPlaylists.put({ id: "ai-1-2", ...input, songs: [song] });
    await ctx.playback.playList([playableOf(song)], 0, {
      kind: "ai",
      id: "ai-1-2",
      name: "Night drive",
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core}>{children}</Wrapper>
    );
    const { result } = await renderHook(
      () => ({ library: useLibrary(), save: useSaveAiPlaylist() }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.library.isFetching).toBe(false);
    });
    await act(() => {
      result.current.save.mutate(vars);
    });
    await waitFor(() => {
      expect(result.current.save.isError).toBe(true);
    });
    const error = result.current.save.error;
    expect(error instanceof OutcomeError && error.outcome).toEqual(rejected);
    expect(ctx.listLibrary).toHaveBeenCalledTimes(1);
    expect(ctx.aiUnsavedPlaylists.get("ai-1-2")).not.toBeNull();
    expect(ctx.playback.getState().source).toEqual({
      kind: "ai",
      id: "ai-1-2",
      name: "Night drive",
    });
  });
});

describe("usePlaylistsWithTrack", () => {
  function setupMembership(headers: Record<string, string>) {
    const send = jest.fn<HttpPort["send"]>(() =>
      Promise.resolve({
        status: 200,
        headers,
        body: JSON.stringify({ ok: true, data: { playlist_ids: ["p1"] } }),
      }),
    );
    const auth = makeAuth();
    const log = makeLog();
    const client = createHttpClient({ http: { send }, auth, log, baseUrl: "test://api" });
    const core: Core = {
      ...makeCore().core,
      auth,
      log,
      playlists: createPlaylistsService(client),
    };
    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={core} client={queryClient}>
        {children}
      </Wrapper>
    );
    return { send, wrapper };
  }

  async function mountMembership(wrapper: ReturnType<typeof setupMembership>["wrapper"]) {
    const rendered = await renderHook(() => usePlaylistsWithTrack("t 1"), { wrapper });
    await waitFor(() => {
      expect(rendered.result.current.isFetching).toBe(false);
    });
    return rendered;
  }

  it("returns the playlist ids", async () => {
    const { send, wrapper } = setupMembership({});
    const { result } = await mountMembership(wrapper);
    expect(result.current.data).toEqual(["p1"]);
    expect(send.mock.calls[0]?.[0].url).toBe("test://api/playlists/owned-with-track/t%201");
  });

  it("keeps it fresh for its Cache-Control max-age", async () => {
    const { send, wrapper } = setupMembership({ "cache-control": "max-age=60" });
    await mountMembership(wrapper);
    await mountMembership(wrapper);
    expect(send).toHaveBeenCalledTimes(1);
    jest.useFakeTimers({ advanceTimers: true });
    jest.advanceTimersByTime(61_000);
    await mountMembership(wrapper);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("treats private, no-cache as stale at once", async () => {
    const { send, wrapper } = setupMembership({ "cache-control": "private, no-cache" });
    await mountMembership(wrapper);
    await mountMembership(wrapper);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("the playlist write mutations", () => {
  const input = {
    track_id: "t1",
    title: "Song",
    artists: [{ id: "ar1", name: "Artist" }],
    album: "Album",
    album_id: "al1",
    thumbnail_url: "test://img/t1",
    duration_seconds: 200,
  };

  function mount(options: Parameters<typeof makeCore>[0] = {}) {
    const ctx = makeCore(options);
    const queryClient = createTestQueryClient();
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core} client={queryClient}>
        {children}
      </Wrapper>
    );
    const keys = () => invalidate.mock.calls.map((call) => call[0]?.queryKey);
    return { ctx, wrapper, keys, invalidate };
  }

  const refreshed = [
    ["library"],
    ["playlists", "mine"],
    ["playlist", "user", "p1"],
    ["playlists", "withTrack", "t1"],
  ];

  it("add invalidates the library, the playlists, that playlist and its membership on success", async () => {
    const { ctx, wrapper, keys } = mount();
    const { result } = await renderHook(() => useAddToPlaylist(), { wrapper });
    await act(() => result.current.mutateAsync({ playlist: playlistFixture, input }));
    expect(ctx.addTrackToPlaylist).toHaveBeenCalledWith("p1", input);
    expect(keys()).toEqual(expect.arrayContaining(refreshed));
  });

  it("add refreshes nothing when it fails", async () => {
    const { wrapper, keys } = mount({
      addTrackToPlaylist: () =>
        Promise.resolve({ kind: "api_failure", reason: "playlist_not_found" }),
    });
    const { result } = await renderHook(() => useAddToPlaylist(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ playlist: playlistFixture, input }).catch(() => undefined);
    });
    expect(keys()).toEqual([]);
  });

  it("remove invalidates the library, the playlists, that playlist and its membership on success", async () => {
    const { ctx, wrapper, keys } = mount();
    const { result } = await renderHook(() => useRemoveFromPlaylist(), { wrapper });
    await act(() => result.current.mutateAsync({ playlistId: "p1", trackId: "t1" }));
    expect(ctx.removeTrackFromPlaylist).toHaveBeenCalledWith("p1", "t1");
    expect(keys()).toEqual(expect.arrayContaining(refreshed));
  });

  it("create-with-track refreshes the library and the playlists even when the add fails", async () => {
    const { ctx, wrapper, keys } = mount({
      createPlaylistWithTrack: () =>
        Promise.resolve({ kind: "api_failure", reason: "upstream_error" }),
    });
    const { result } = await renderHook(() => useCreatePlaylistWithTrack(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ title: "New one", input }).catch(() => undefined);
    });
    expect(ctx.createPlaylistWithTrack).toHaveBeenCalledWith("New one", input);
    expect(keys()).toEqual(
      expect.arrayContaining([
        ["library"],
        ["playlists", "mine"],
        ["playlists", "withTrack", "t1"],
      ]),
    );
    expect(result.current.isError).toBe(true);
  });

  it("edit invalidates the library, the playlists, that playlist's header and the recents on success", async () => {
    const { ctx, wrapper, invalidate } = mount();
    const { result } = await renderHook(() => useUpdatePlaylist(), { wrapper });
    await act(() => result.current.mutateAsync({ id: "p1", input: { title: "New" } }));
    expect(ctx.updatePlaylist).toHaveBeenCalledWith("p1", { title: "New" });
    const filters = invalidate.mock.calls.map((call) => call[0]);
    expect(filters).toEqual(
      expect.arrayContaining([
        { queryKey: ["library"] },
        { queryKey: ["playlists", "mine"] },
        { queryKey: ["playlist", "user", "p1"], exact: true },
        { queryKey: ["recents"] },
      ]),
    );
    expect(ctx.registerRecent).not.toHaveBeenCalled();
  });

  const playable = {
    trackId: "t1",
    title: "Song",
    artists: [{ id: "ar1", name: "Artist" }],
    album: "Album",
    albumId: "al1",
    coverUrl: null,
    image: null,
    durationSeconds: 200,
  };

  it("edit renames the playback source when it is that playlist", async () => {
    const { ctx, wrapper } = mount();
    await ctx.playback.playList([playable], 0, { kind: "playlist", id: "p1", name: "Old" });
    const { queue } = ctx.playback.getState();
    const { result } = await renderHook(() => useUpdatePlaylist(), { wrapper });
    await act(() => result.current.mutateAsync({ id: "p1", input: { title: "New one" } }));
    expect(ctx.playback.getState().source?.name).toBe("New one");
    expect(ctx.playback.getState().queue).toBe(queue);
  });

  it("edit leaves another playback source alone", async () => {
    const { ctx, wrapper } = mount();
    await ctx.playback.playList([playable], 0, { kind: "playlist", id: "p2", name: "Old" });
    const { result } = await renderHook(() => useUpdatePlaylist(), { wrapper });
    await act(() => result.current.mutateAsync({ id: "p1", input: { title: "New one" } }));
    expect(ctx.playback.getState().source?.name).toBe("Old");
  });

  it("edit refreshes nothing when it fails", async () => {
    const { ctx, wrapper, keys } = mount({
      updatePlaylist: () => Promise.resolve({ kind: "api_failure", reason: "upstream_error" }),
    });
    const { result } = await renderHook(() => useUpdatePlaylist(), { wrapper });
    let error: unknown;
    await act(async () => {
      error = await result.current
        .mutateAsync({ id: "p1", input: { title: "New" } })
        .catch((caught: unknown) => caught);
    });
    expect(error).toBeInstanceOf(OutcomeError);
    expect(keys()).toEqual([]);
    expect(ctx.playback.getState().source).toBeNull();
  });

  it("delete invalidates the library, the playlists and the recents, not the deleted playlist", async () => {
    const { ctx, wrapper, keys } = mount();
    const { result } = await renderHook(() => useDeletePlaylist(), { wrapper });
    await act(() => result.current.mutateAsync("p1"));
    expect(ctx.deletePlaylist).toHaveBeenCalledWith("p1");
    expect(keys()).toEqual(
      expect.arrayContaining([["library"], ["playlists", "mine"], ["recents"]]),
    );
    expect(keys()).not.toContainEqual(["playlist", "user", "p1"]);
    expect(ctx.registerRecent).not.toHaveBeenCalled();
  });

  it("delete refreshes nothing when it fails", async () => {
    const { wrapper, keys } = mount({
      deletePlaylist: () => Promise.resolve({ kind: "api_failure", reason: "upstream_error" }),
    });
    const { result } = await renderHook(() => useDeletePlaylist(), { wrapper });
    let error: unknown;
    await act(async () => {
      error = await result.current.mutateAsync("p1").catch((caught: unknown) => caught);
    });
    expect(error).toBeInstanceOf(OutcomeError);
    expect(keys()).toEqual([]);
  });
});

describe("usePlaylistTrackEditor", () => {
  function mount(options: Parameters<typeof makeCore>[0] = {}) {
    const ctx = makeCore(options);
    const queryClient = createTestQueryClient();
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const reset = jest.spyOn(queryClient, "resetQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Wrapper core={ctx.core} client={queryClient}>
        {children}
      </Wrapper>
    );
    const keys = () => invalidate.mock.calls.map((call) => call[0]?.queryKey);
    return { ctx, wrapper, keys, reset };
  }

  it("sends a move and a remove through the service in the order applied", async () => {
    const { ctx, wrapper } = mount();
    const { result } = await renderHook(() => usePlaylistTrackEditor("p1"), { wrapper });
    await act(async () => {
      await result.current.move(0, 2);
      await result.current.remove("t7");
    });
    expect(ctx.moveTrack).toHaveBeenCalledWith("p1", 1, 3);
    expect(ctx.removeTrackFromPlaylist).toHaveBeenCalledWith("p1", "t7");
    expect(ctx.moveTrack.mock.invocationCallOrder[0]).toBeLessThan(
      ctx.removeTrackFromPlaylist.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("unmounting invalidates the library, the playlists, the playlist and the removed tracks' membership after the queue settles", async () => {
    const { wrapper, keys } = mount();
    const { result, unmount } = await renderHook(() => usePlaylistTrackEditor("p1"), { wrapper });
    await act(async () => {
      await result.current.move(0, 2);
      await result.current.remove("t7");
    });
    expect(keys()).toEqual([]);
    await unmount();
    await waitFor(() => {
      expect(keys()).toEqual(
        expect.arrayContaining([
          ["library"],
          ["playlists", "mine"],
          ["playlist", "user", "p1"],
          ["playlists", "withTrack", "t7"],
        ]),
      );
    });
  });

  it("unmounting refreshes nothing when no edit was sent", async () => {
    const { wrapper, keys } = mount();
    const { result, unmount } = await renderHook(() => usePlaylistTrackEditor("p1"), { wrapper });
    await act(async () => {
      await result.current.move(2, 2);
    });
    await unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(keys()).toEqual([]);
  });

  it("reload resets the playlist's tracks query once the queue settles and accepts edits again", async () => {
    const { ctx, wrapper, reset } = mount({
      moveTrack: () => Promise.resolve({ kind: "api_failure", reason: "order_key_conflict" }),
    });
    const { result } = await renderHook(() => usePlaylistTrackEditor("p1"), { wrapper });
    await act(async () => {
      expect((await result.current.move(0, 1)).kind).toBe("failed");
      expect((await result.current.move(1, 0)).kind).toBe("dropped");
    });
    expect(ctx.moveTrack).toHaveBeenCalledTimes(1);
    await act(async () => {
      await result.current.reload();
    });
    expect(reset).toHaveBeenCalledWith({ queryKey: ["playlist", "user", "p1", "tracks"] });
    await act(async () => {
      expect((await result.current.move(1, 0)).kind).toBe("failed");
    });
    expect(ctx.moveTrack).toHaveBeenCalledTimes(2);
  });
});
