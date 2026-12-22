// packages/core/test/services/playback.test.ts
//
// Tests for the playback controller.
//
// Tested:
// - createPlaybackController over a fake player and a fake stream resolver
//
// What is covered:
// - with data, expected empty (an empty or out-of-range start), the typed resolution failure and the player error
// - the listen identity: bumped on every track start, repeat-one replay and list end, kept by a seek
// - toggle, next, previous with its restart rule, skipTo, seek, shuffle on and off, repeat one, ended at the end of the list, a stale resolution, stop
// - renaming the current source in place, ignoring another source or an idle controller
// - swapping the current source for another (an unsaved AI playlist that was saved) keeping the queue, the track, the status, the seed and sourceStart, ignoring another list or an idle controller
// - the HTTP status and the unplayable reason of an unplayable answer in the state: kept on that failure, null on any other failure, a player error and a restart
// - the seed of a source, the sourceStart counter, autoplay at the end of the queue (shuffle, repeat one, no suggestions, stale suggestions) and next at the last track sharing that rule (autoplay off, no suggestions, repeat one, after the list ended, idle) and whether the suggestions are wanted (last track started, the tab asked, sticky, reset by a new source)
// - the effective duration of the current track (the stream's, else the backend's, else the engine's), the end of a track at it, once, with an iOS-style engine (doubled duration, ended only at it) and an Android-style one (real duration, ended on time), and the seek clamped to it
// - the lock screen info after each load with the effective duration (stream, backend, none), kept between tracks, cleared on stop, failure, player error, list end and a cancelled start; remote next and previous behaving as the buttons (autoplay, repeat one, the restart rule, while resolving, idle); the engine paused, not unloaded, between tracks
// - an unavailable track (the resolver's UNAVAILABLE_REASON): failed published, remembered, then skipped to the next track or the end of the queue (autoplay, no looping, repeat one, play after it); every other failure staying failed with retry
// - setImageColors: the current track, the queue and the seed filled without a load, a play or a change of status, position, listen or sourceStart; kept after next and shuffle on and off; no notification when nothing matches or idle
// - Not applicable: ok:false reasons, because the controller does not call the API
//
// Run with: pnpm --filter @beatly/core test -- playback
//
// SEE: packages/core/src/services/playback.ts

import { describe, expect, it, vi } from "vitest";

import type { PlayableTrack, PlaybackSource } from "../../src/services/playback.ts";
import {
  PREVIOUS_RESTARTS_AFTER_SECONDS,
  UNAVAILABLE_REASON,
  createPlaybackController,
} from "../../src/services/playback.ts";
import { createFakeLog } from "../fakes/log.ts";
import { createFakePlayer } from "../fakes/player.ts";
import { createFakeStreams } from "../fakes/streams.ts";
import { tiers } from "../fakes/images.ts";

const track = (id: string): PlayableTrack => ({
  trackId: id,
  title: `Song ${id}`,
  artists: [{ id: "ar1", name: "Artist" }],
  album: "Album",
  albumId: "a1",
  coverUrl: null,
  image: null,
  durationSeconds: 200,
});

const list = ["t1", "t2", "t3"].map(track);
const source: PlaybackSource = { kind: "album", id: "a1", name: "Album" };
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function setup(random?: () => number, playerOptions: Parameters<typeof createFakePlayer>[0] = {}) {
  const player = createFakePlayer(playerOptions);
  const streams = createFakeStreams();
  const log = createFakeLog();
  const unavailable = { mark: vi.fn<(trackId: string) => void>() };
  const controller = createPlaybackController({
    player: player.port,
    streams: streams.resolver,
    log: log.port,
    unavailable,
    ...(random === undefined ? {} : { random }),
  });
  return { controller, player, streams, log, unavailable };
}

const loads = (calls: { type: string; url?: string }[]) =>
  calls.filter((c) => c.type === "load").map((c) => c.url);

describe("playList", () => {
  it("plays the tapped track of a list and continues to the next one when it ends", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 1, source);
    player.advance(1);
    const state = controller.getState();
    expect(state.current?.trackId).toBe("t2");
    expect(state.index).toBe(1);
    expect(state.source).toEqual(source);
    expect(state.status).toBe("playing");
    expect(player.calls).toEqual([{ type: "load", url: "test://audio/t2" }, { type: "play" }]);
    player.emit({ type: "ended" });
    await flush();
    expect(loads(player.calls)).toEqual(["test://audio/t2", "test://audio/t3"]);
    expect(controller.getState().current?.trackId).toBe("t3");
  });

  it("stays idle and logs when started with an empty list", async () => {
    const { controller, player, streams, log } = setup();
    await controller.playList([], 0, source);
    expect(controller.getState().status).toBe("idle");
    expect(controller.getState().current).toBeNull();
    expect(streams.calls).toEqual([]);
    expect(player.calls).toEqual([]);
    expect(log.entries.map((e) => [e.level, e.message])).toEqual([
      ["warn", "playback.invalid_start"],
    ]);
  });

  it("stays idle when the start index is out of range", async () => {
    const { controller, player, streams } = setup();
    await controller.playList(list, 3, source);
    expect(controller.getState().status).toBe("idle");
    expect(streams.calls).toEqual([]);
    expect(player.calls).toEqual([]);
  });

  it("draws a resolution failure as failed with its cause and does not skip", async () => {
    const { controller, player, streams, log } = setup();
    streams.answer("t1", { kind: "failure", cause: "unplayable" });
    await controller.playList(list, 0, source);
    const state = controller.getState();
    expect(state.status).toBe("failed");
    expect(state.failure).toBe("unplayable");
    expect(state.index).toBe(0);
    expect(loads(player.calls)).toEqual([]);
    expect(log.entries.some((e) => e.level === "warn" && e.fields?.cause === "unplayable")).toBe(
      true,
    );
  });

  it("keeps a timeout or network resolution failure as its cause", async () => {
    const { controller, streams } = setup();
    streams.answer("t1", { kind: "failure", cause: "timeout" });
    await controller.playList(list, 0, source);
    expect(controller.getState().failure).toBe("timeout");
    streams.answer("t1", { kind: "failure", cause: "network" });
    await controller.retry();
    expect(controller.getState().failure).toBe("network");
  });

  it("turns a player error event into a playback failure", async () => {
    const { controller, player, log } = setup();
    await controller.playList(list, 0, source);
    player.emit({ type: "error", message: "boom" });
    expect(controller.getState().status).toBe("failed");
    expect(controller.getState().failure).toBe("playback");
    expect(log.entries.at(-1)?.message).toBe("playback.player_error");
  });

  it("drops a resolution that a later tap overtook", async () => {
    const { controller, player, streams } = setup();
    const settle = streams.hold("t1");
    const first = controller.playList(list, 0, source);
    await controller.playList(list, 1, source);
    settle({ kind: "resolved", url: "test://audio/t1" });
    await first;
    expect(loads(player.calls)).toEqual(["test://audio/t2"]);
    expect(controller.getState().current?.trackId).toBe("t2");
  });
});

describe("starting while another track is loaded", () => {
  it("pauses the previous track before the next one resolves, so pause leaves nothing playing", async () => {
    const { controller, player, streams } = setup();
    await controller.playList(list, 0, source);
    player.advance(1);
    const settle = streams.hold("t2");
    const pending = controller.next();
    expect(player.calls.at(-1)).toEqual({ type: "pause" });
    await controller.toggle();
    expect(controller.getState().status).toBe("paused");
    settle({ kind: "resolved", url: "test://audio/t2" });
    await pending;
    expect(loads(player.calls)).toEqual(["test://audio/t1"]);
    expect(player.calls.filter((c) => c.type === "play")).toHaveLength(1);
  });

  it("has paused the previous track and cleared the lock screen when the next resolution fails", async () => {
    const { controller, player, streams } = setup();
    await controller.playList(list, 0, source);
    streams.answer("t2", { kind: "failure", cause: "unplayable" });
    await controller.next();
    expect(controller.getState().status).toBe("failed");
    expect(player.calls.at(-1)).toEqual({ type: "pause" });
    expect(player.calls.filter((c) => c.type === "pause")).toHaveLength(2);
    expect(player.nowPlaying.at(-1)).toBeNull();
  });

  it("pauses the engine again when toggle cancels the resolution", async () => {
    const { controller, player, streams } = setup();
    await controller.playList(list, 0, source);
    player.advance(1);
    streams.hold("t2");
    const pending = controller.next();
    expect(player.calls.filter((c) => c.type === "pause")).toHaveLength(1);
    await controller.toggle();
    expect(player.calls.filter((c) => c.type === "pause")).toHaveLength(2);
    expect(player.nowPlaying.at(-1)).toBeNull();
    void pending;
  });
});

describe("toggle", () => {
  it("pauses while playing and plays while paused", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    player.advance(1);
    await controller.toggle();
    expect(controller.getState().status).toBe("paused");
    await controller.toggle();
    expect(controller.getState().status).toBe("playing");
    expect(player.calls.map((c) => c.type)).toEqual(["load", "play", "pause", "play"]);
  });

  it("retries a failed track on toggle", async () => {
    const { controller, player, streams } = setup();
    streams.answer("t1", { kind: "failure", cause: "network" });
    await controller.playList(list, 0, source);
    streams.answer("t1", { kind: "resolved", url: "test://audio/t1" });
    await controller.toggle();
    expect(loads(player.calls)).toEqual(["test://audio/t1"]);
    expect(controller.getState().failure).toBeNull();
  });

  it("does nothing on toggle when idle", async () => {
    const { controller, player } = setup();
    await controller.toggle();
    expect(controller.getState().status).toBe("idle");
    expect(player.calls).toEqual([]);
  });
});

describe("next and previous", () => {
  it("goes to the next track even with repeat one on", async () => {
    const { controller } = setup();
    await controller.playList(list, 0, source);
    controller.setRepeatOne(true);
    await controller.next();
    expect(controller.getState().current?.trackId).toBe("t2");
  });

  it("does nothing on next at the last track", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 2, source);
    const before = player.calls.length;
    await controller.next();
    expect(controller.getState().current?.trackId).toBe("t3");
    expect(player.calls.length).toBe(before);
  });

  it("restarts the track on previous after three seconds", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 1, source);
    player.advance(PREVIOUS_RESTARTS_AFTER_SECONDS + 1);
    await controller.previous();
    expect(controller.getState().current?.trackId).toBe("t2");
    expect(player.calls.at(-1)).toEqual({ type: "seek", seconds: 0 });
  });

  it("goes to the previous track within the first three seconds", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 1, source);
    player.advance(1);
    await controller.previous();
    expect(controller.getState().current?.trackId).toBe("t1");
  });

  it("restarts the first track on previous", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    player.advance(1);
    await controller.previous();
    expect(controller.getState().current?.trackId).toBe("t1");
    expect(player.calls.at(-1)).toEqual({ type: "seek", seconds: 0 });
  });
});

describe("skipTo", () => {
  const five = ["t1", "t2", "t3", "t4", "t5"].map(track);

  it("plays the track at a position of the queue", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    await controller.skipTo(2);
    expect(controller.getState().current?.trackId).toBe("t3");
    expect(controller.getState().index).toBe(2);
    expect(controller.getState().source).toEqual(source);
    expect(loads(player.calls).at(-1)).toBe("test://audio/t3");
  });

  it("keeps the shuffled order and jumps in play order", async () => {
    const { controller } = setup(() => 0);
    controller.setShuffle(true);
    await controller.playList(five, 2, source);
    const before = controller.getState().queue.map((t) => t.trackId);
    await controller.skipTo(3);
    expect(controller.getState().queue.map((t) => t.trackId)).toEqual(before);
    expect(controller.getState().index).toBe(3);
    expect(controller.getState().current?.trackId).toBe(before[3]);
  });

  it("logs and ignores a position out of range", async () => {
    const { controller, log } = setup();
    await controller.playList(list, 0, source);
    await controller.skipTo(3);
    await controller.skipTo(-1);
    expect(controller.getState().index).toBe(0);
    expect(log.entries.filter((e) => e.message === "playback.invalid_skip")).toHaveLength(2);
  });

  it("does nothing while idle", async () => {
    const { controller, player, log } = setup();
    await controller.skipTo(0);
    expect(controller.getState().status).toBe("idle");
    expect(player.calls).toEqual([]);
    expect(log.entries.map((e) => e.message)).toEqual(["playback.invalid_skip"]);
  });
});

describe("seek", () => {
  it("clamps a seek to the duration and moves the position at once", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    player.advance(1);
    const pending = controller.seek(999);
    expect(controller.getState().positionSeconds).toBe(200);
    await pending;
    expect(player.calls.at(-1)).toEqual({ type: "seek", seconds: 200 });
    await controller.seek(-5);
    expect(controller.getState().positionSeconds).toBe(0);
  });
});

describe("shuffle", () => {
  const five = ["t1", "t2", "t3", "t4", "t5"].map(track);
  const ids = (c: ReturnType<typeof setup>["controller"]) =>
    c.getState().queue.map((t) => t.trackId);

  it("keeps the current track first when shuffle turns on", async () => {
    const { controller } = setup(() => 0);
    await controller.playList(five, 2, source);
    controller.setShuffle(true);
    expect(controller.getState().index).toBe(0);
    expect(controller.getState().current?.trackId).toBe("t3");
    expect(ids(controller)).toEqual(["t3", "t2", "t4", "t5", "t1"]);
  });

  it("restores the original order at the current track when shuffle turns off", async () => {
    const { controller } = setup(() => 0);
    await controller.playList(five, 2, source);
    controller.setShuffle(true);
    controller.setShuffle(false);
    expect(ids(controller)).toEqual(["t1", "t2", "t3", "t4", "t5"]);
    expect(controller.getState().index).toBe(2);
    expect(controller.getState().current?.trackId).toBe("t3");
  });

  it("restores the right position when the list holds the same track twice", async () => {
    const { controller } = setup(() => 0);
    const twice = [track("t1"), track("t2"), track("t1")];
    await controller.playList(twice, 2, source);
    controller.setShuffle(true);
    controller.setShuffle(false);
    expect(controller.getState().index).toBe(2);
  });

  it("starts a list shuffled from the tapped track when shuffle is on", async () => {
    const { controller, player } = setup(() => 0);
    controller.setShuffle(true);
    await controller.playList(five, 3, source);
    expect(controller.getState().current?.trackId).toBe("t4");
    expect(controller.getState().index).toBe(0);
    expect(loads(player.calls)).toEqual(["test://audio/t4"]);
  });
});

describe("ended", () => {
  it("replays the track when it ends with repeat one on", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    player.advance(1);
    controller.setRepeatOne(true);
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().current?.trackId).toBe("t1");
    expect(player.calls.slice(-2)).toEqual([{ type: "seek", seconds: 0 }, { type: "play" }]);
  });

  it("pauses at the start of the last track when the list ends", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 2, source);
    player.advance(5);
    player.emit({ type: "ended" });
    await flush();
    const state = controller.getState();
    expect(state.current?.trackId).toBe("t3");
    expect(state.status).toBe("paused");
    expect(state.positionSeconds).toBe(0);
  });

  it("handles ended once per track", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    player.emit({ type: "ended" });
    player.emit({ type: "ended" });
    await flush();
    expect(loads(player.calls)).toEqual(["test://audio/t1", "test://audio/t2"]);
  });
});

describe("ended again after the list ended", () => {
  const endLastAndPlayAgain = async () => {
    const ctx = setup();
    await ctx.controller.playList([track("t1")], 0, source);
    ctx.player.advance(5);
    ctx.player.emit({ type: "ended" });
    await flush();
    await ctx.controller.toggle();
    ctx.player.advance(5);
    return ctx;
  };

  it("pauses at position 0 and seeks 0 again", async () => {
    const { controller, player } = await endLastAndPlayAgain();
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().status).toBe("paused");
    expect(controller.getState().positionSeconds).toBe(0);
    expect(player.calls.filter((c) => c.type === "seek")).toHaveLength(2);
  });

  it("replays with repeat one on", async () => {
    const { controller, player } = await endLastAndPlayAgain();
    controller.setRepeatOne(true);
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().status).toBe("playing");
    expect(player.calls.slice(-2)).toEqual([{ type: "seek", seconds: 0 }, { type: "play" }]);
  });
});

describe("play after the list ended", () => {
  const endTheList = async (shuffle: boolean) => {
    const ctx = setup(() => 0);
    ctx.controller.setShuffle(shuffle);
    await ctx.controller.playList(list, 1, source);
    const last = ctx.controller.getState().queue.length - 1;
    await ctx.controller.skipTo(last);
    ctx.player.advance(5);
    ctx.player.emit({ type: "ended" });
    await flush();
    return ctx;
  };

  it("restarts from the first track of the list order with shuffle off", async () => {
    const { controller, player } = await endTheList(false);
    expect(controller.getState().status).toBe("paused");
    expect(controller.getState().current?.trackId).toBe("t3");
    await controller.toggle();
    const state = controller.getState();
    expect(state.index).toBe(0);
    expect(state.current?.trackId).toBe("t1");
    expect(state.status).toBe("loading");
    expect(loads(player.calls).at(-1)).toBe("test://audio/t1");
  });

  it("restarts from position 0 of the shuffled order with shuffle on", async () => {
    const { controller } = await endTheList(true);
    const first = controller.getState().queue[0];
    expect(controller.getState().current?.trackId).not.toBe(first?.trackId);
    await controller.toggle();
    const state = controller.getState();
    expect(state.index).toBe(0);
    expect(state.current?.trackId).toBe(first?.trackId);
    expect(state.queue[0]?.trackId).toBe(first?.trackId);
  });

  it("only resumes a pause while the list is still running", async () => {
    const { controller } = setup();
    await controller.playList(list, 1, source);
    await controller.toggle();
    await controller.toggle();
    expect(controller.getState().index).toBe(1);
    expect(controller.getState().status).toBe("playing");
  });
});

describe("state", () => {
  it("returns the same snapshot until something changes and notifies subscribers", async () => {
    const { controller } = setup();
    let notified = 0;
    const off = controller.subscribe(() => {
      notified += 1;
    });
    const first = controller.getState();
    expect(controller.getState()).toBe(first);
    await controller.playList(list, 0, source);
    expect(controller.getState()).not.toBe(first);
    expect(notified).toBeGreaterThan(0);
    off();
    const seen = notified;
    controller.setRepeatOne(true);
    expect(notified).toBe(seen);
  });

  it("keeps the current track object across progress events", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    const current = controller.getState().current;
    player.advance(1);
    player.advance(1);
    expect(controller.getState().current).toBe(current);
  });

  it("unloads and returns to idle on stop", async () => {
    const { controller, player } = setup();
    controller.setShuffle(true);
    await controller.playList(list, 0, source);
    controller.stop();
    const state = controller.getState();
    expect(state.status).toBe("idle");
    expect(state.current).toBeNull();
    expect(state.index).toBe(-1);
    expect(state.shuffle).toBe(true);
    expect(player.calls.at(-1)).toEqual({ type: "unload" });
    expect(player.nowPlaying.at(-1)).toBeNull();
  });
});

describe("listen", () => {
  it("starts a new listen on every track start", async () => {
    const { controller, streams } = setup();
    expect(controller.getState().listen).toBe(0);
    await controller.playList(list, 0, source);
    const seen = [controller.getState().listen];
    await controller.next();
    seen.push(controller.getState().listen);
    await controller.skipTo(0);
    seen.push(controller.getState().listen);
    streams.answer("t1", { kind: "failure", cause: "timeout" });
    await controller.skipTo(0);
    streams.answer("t1", { kind: "resolved", url: "test://audio/t1" });
    await controller.retry();
    seen.push(controller.getState().listen);
    expect(seen[0]).toBeGreaterThan(0);
    expect(seen[1]).toBeGreaterThan(seen[0] ?? 0);
    expect(seen[2]).toBeGreaterThan(seen[1] ?? 0);
    expect(seen[3]).toBeGreaterThan(seen[2] ?? 0);
  });

  it("starts a new listen when repeat one replays the track", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    const before = controller.getState();
    controller.setRepeatOne(true);
    player.emit({ type: "ended" });
    await flush();
    const after = controller.getState();
    expect(after.listen).toBeGreaterThan(before.listen);
    expect(after.current).toBe(before.current);
  });

  it("keeps the listen on a seek and on previous's restart", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 1, source);
    const before = controller.getState().listen;
    player.advance(PREVIOUS_RESTARTS_AFTER_SECONDS + 1);
    await controller.seek(100);
    await controller.previous();
    expect(controller.getState().current?.trackId).toBe("t2");
    expect(controller.getState().listen).toBe(before);
  });

  it("starts a new listen when the list ends", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 2, source);
    const before = controller.getState().listen;
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().status).toBe("paused");
    expect(controller.getState().listen).toBeGreaterThan(before);
  });

  it("is idle with listen 0 after stop", async () => {
    const { controller } = setup();
    await controller.playList(list, 0, source);
    controller.stop();
    expect(controller.getState().listen).toBe(0);
  });
});

describe("renameSource", () => {
  const playlist: PlaybackSource = { kind: "playlist", id: "p1", name: "Old" };

  it("renames the current source in place and keeps the queue, the track and the status", async () => {
    const { controller, player } = setup();
    await controller.playList([track("t1"), track("t2")], 0, playlist);
    player.advance(1);
    const before = controller.getState();
    const callsBefore = player.calls.length;
    controller.renameSource({ kind: "playlist", id: "p1" }, "New");
    const after = controller.getState();
    expect(after.source).toEqual({ kind: "playlist", id: "p1", name: "New" });
    expect(after.queue).toBe(before.queue);
    expect(after.current).toBe(before.current);
    expect(after.status).toBe(before.status);
    expect(after.index).toBe(before.index);
    expect(player.calls).toHaveLength(callsBefore);
  });

  it("does nothing while idle", () => {
    const { controller } = setup();
    const listener = vi.fn();
    controller.subscribe(listener);
    const before = controller.getState();
    controller.renameSource({ kind: "playlist", id: "p1" }, "New");
    expect(controller.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it("ignores another list's source", async () => {
    const { controller } = setup();
    await controller.playList(list, 0, playlist);
    controller.renameSource({ kind: "playlist", id: "p2" }, "New");
    controller.renameSource({ kind: "album", id: "p1" }, "New");
    expect(controller.getState().source?.name).toBe("Old");
  });

  it("does not notify when the name is the same", async () => {
    const { controller } = setup();
    await controller.playList(list, 0, playlist);
    const listener = vi.fn();
    controller.subscribe(listener);
    controller.renameSource({ kind: "playlist", id: "p1" }, "Old");
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("replaceSource", () => {
  const unsaved: PlaybackSource = { kind: "ai", id: "ai-1-2", name: "Night drive" };
  const saved: PlaybackSource = { kind: "playlist", id: "p9", name: "Night drive" };

  it("swaps the source of this list keeping the queue, the index, the status, the seed and sourceStart", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 1, unsaved);
    player.advance(1);
    const before = controller.getState();
    const callsBefore = player.calls.length;
    controller.replaceSource({ kind: "ai", id: "ai-1-2" }, saved);
    const after = controller.getState();
    expect(after.source).toEqual(saved);
    expect(after.queue).toBe(before.queue);
    expect(after.current).toBe(before.current);
    expect(after.index).toBe(before.index);
    expect(after.status).toBe(before.status);
    expect(after.seed).toBe(before.seed);
    expect(after.sourceStart).toBe(before.sourceStart);
    expect(player.calls).toHaveLength(callsBefore);
  });

  it("does nothing while idle", () => {
    const { controller } = setup();
    const listener = vi.fn();
    controller.subscribe(listener);
    const before = controller.getState();
    controller.replaceSource({ kind: "ai", id: "ai-1-2" }, saved);
    expect(controller.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it("leaves another source alone (other kind, other id)", async () => {
    const { controller } = setup();
    await controller.playList(list, 0, unsaved);
    controller.replaceSource({ kind: "ai", id: "ai-1-3" }, saved);
    controller.replaceSource({ kind: "playlist", id: "ai-1-2" }, saved);
    expect(controller.getState().source).toEqual(unsaved);
  });
});

describe("failure details", () => {
  it("carries the resolver's http status on an unplayable failure and null on any other failure or a restart", async () => {
    const { controller, player, streams } = setup();
    streams.answer("t1", { kind: "failure", cause: "unplayable", httpStatus: 403 });
    await controller.playList(list, 0, source);
    expect(controller.getState().status).toBe("failed");
    expect(controller.getState().failureHttpStatus).toBe(403);
    expect(controller.getState().failureUnplayableReason).toBeNull();

    streams.answer("t1", { kind: "resolved", url: "test://audio/t1" });
    const retrying = controller.retry();
    expect(controller.getState().status).toBe("loading");
    expect(controller.getState().failureHttpStatus).toBeNull();
    await retrying;

    player.emit({ type: "error", message: "boom" });
    expect(controller.getState().failure).toBe("playback");
    expect(controller.getState().failureHttpStatus).toBeNull();
  });

  it("carries the resolver's unplayable reason and clears it on a restart and on a player error", async () => {
    const { controller, player, streams } = setup();
    expect(controller.getState().failureUnplayableReason).toBeNull();
    streams.answer("t1", {
      kind: "failure",
      cause: "unplayable",
      unplayableReason: "not_playable",
    });
    await controller.playList(list, 0, source);
    expect(controller.getState().failureUnplayableReason).toBe("not_playable");
    expect(controller.getState().failureHttpStatus).toBeNull();

    streams.answer("t1", { kind: "resolved", url: "test://audio/t1" });
    const retrying = controller.retry();
    expect(controller.getState().failureUnplayableReason).toBeNull();
    await retrying;

    player.emit({ type: "error", message: "boom" });
    expect(controller.getState().failure).toBe("playback");
    expect(controller.getState().failureUnplayableReason).toBeNull();
  });

  it("has no unplayable reason for a failure without one", async () => {
    const { controller, streams } = setup();
    streams.answer("t1", { kind: "failure", cause: "timeout" });
    await controller.playList(list, 0, source);
    expect(controller.getState().failure).toBe("timeout");
    expect(controller.getState().failureUnplayableReason).toBeNull();
  });
});

const suggested = ["s1", "s2", "s3"].map(track);

describe("autoplay", () => {
  async function ended(player: ReturnType<typeof setup>["player"], times: number) {
    for (let i = 0; i < times; i += 1) {
      player.emit({ type: "ended" });
      await flush();
    }
  }

  it("starts the suggestions as a track source of the seed when the list ends with autoplay on", async () => {
    const { controller, streams, player } = setup();
    controller.setAutoplay(true);
    await controller.playList(list, 0, source);
    controller.setSuggestions("t1", suggested.slice(0, 2));
    await ended(player, 3);
    const state = controller.getState();
    expect(state.current?.trackId).toBe("s1");
    expect(state.queue.map((t) => t.trackId)).toEqual(["s1", "s2"]);
    expect(state.source).toEqual({ kind: "track", id: "t1", name: "Song t1" });
    expect(state.seed?.trackId).toBe("s1");
    expect(streams.calls.at(-1)).toBe("s1");
  });

  it("plays the following suggestion after the first", async () => {
    const { controller, player } = setup();
    controller.setAutoplay(true);
    await controller.playList(list, 0, source);
    controller.setSuggestions("t1", suggested.slice(0, 2));
    await ended(player, 4);
    expect(controller.getState().current?.trackId).toBe("s2");
  });

  it("pauses at 0 when the list ends with autoplay off", async () => {
    const { controller, player } = setup();
    controller.setAutoplay(true);
    controller.setAutoplay(false);
    await controller.playList(list, 0, source);
    controller.setSuggestions("t1", suggested);
    await ended(player, 3);
    const state = controller.getState();
    expect(state.status).toBe("paused");
    expect(state.positionSeconds).toBe(0);
    expect(state.current?.trackId).toBe("t3");
    expect(player.calls.at(-1)).toEqual({ type: "seek", seconds: 0 });
  });

  it("pauses at 0 when the source has no suggestions", async () => {
    const empty = setup();
    empty.controller.setAutoplay(true);
    await empty.controller.playList(list, 0, source);
    empty.controller.setSuggestions("t1", []);
    await ended(empty.player, 3);
    expect(empty.controller.getState().status).toBe("paused");
    expect(empty.controller.getState().current?.trackId).toBe("t3");

    const none = setup();
    none.controller.setAutoplay(true);
    await none.controller.playList(list, 0, source);
    await ended(none.player, 3);
    expect(none.controller.getState().status).toBe("paused");
    expect(none.controller.getState().positionSeconds).toBe(0);
  });

  it("drops suggestions handed for another seed", async () => {
    const { controller, player, log } = setup();
    controller.setAutoplay(true);
    await controller.playList(list, 0, source);
    controller.setSuggestions("x", suggested);
    await ended(player, 3);
    expect(controller.getState().status).toBe("paused");
    expect(log.entries.map((e) => e.message)).toContain("playback.stale_suggestions");
  });

  it("discards the previous source's suggestions when a new source starts", async () => {
    const { controller, player } = setup();
    controller.setAutoplay(true);
    await controller.playList(list, 0, source);
    controller.setSuggestions("t1", suggested);
    await controller.playList([track("b1")], 0, source);
    await ended(player, 1);
    expect(controller.getState().status).toBe("paused");
    expect(controller.getState().current?.trackId).toBe("b1");
  });

  it("replays the last track with repeat one on and does not autoplay", async () => {
    const { controller, player } = setup();
    controller.setAutoplay(true);
    await controller.playList(list, 2, source);
    controller.setSuggestions("t3", suggested);
    controller.setRepeatOne(true);
    await ended(player, 1);
    expect(controller.getState().current?.trackId).toBe("t3");
    expect(controller.getState().status).toBe("playing");
  });

  it("starts autoplay only after every track of the shuffled order has played", async () => {
    const { controller, player } = setup(() => 0);
    controller.setAutoplay(true);
    controller.setShuffle(true);
    await controller.playList(list, 0, source);
    controller.setSuggestions("t1", suggested);
    await ended(player, 2);
    expect(list.map((t) => t.trackId)).toContain(controller.getState().current?.trackId);
    expect(controller.getState().index).toBe(2);
    await ended(player, 1);
    expect(controller.getState().current?.trackId).toBe("s1");
  });

  it("starts the autoplay list shuffled from the first suggestion when shuffle is on", async () => {
    const { controller, player } = setup(() => 0);
    controller.setAutoplay(true);
    controller.setShuffle(true);
    await controller.playList(list, 0, source);
    controller.setSuggestions("t1", suggested);
    await ended(player, 3);
    const state = controller.getState();
    expect(state.current?.trackId).toBe("s1");
    expect(state.index).toBe(0);
    expect(state.queue.map((t) => t.trackId)).toEqual(["s1", "s3", "s2"]);
  });

  it("starts the suggestions under the seed's track source on next at the last track with autoplay on", async () => {
    const { controller, streams } = setup();
    controller.setAutoplay(true);
    await controller.playList(list, 0, source);
    controller.setSuggestions("t1", suggested.slice(0, 2));
    await controller.next();
    await controller.next();
    expect(controller.getState().current?.trackId).toBe("t3");
    await controller.next();
    const state = controller.getState();
    expect(state.current?.trackId).toBe("s1");
    expect(state.queue.map((t) => t.trackId)).toEqual(["s1", "s2"]);
    expect(state.source).toEqual({ kind: "track", id: "t1", name: "Song t1" });
    expect(state.seed?.trackId).toBe("s1");
    expect(streams.calls.at(-1)).toBe("s1");
  });

  it("does nothing on next at the last track with autoplay off", async () => {
    const { controller, player } = setup();
    controller.setAutoplay(false);
    await controller.playList(list, 2, source);
    controller.setSuggestions("t3", suggested);
    const before = player.calls.length;
    const sourceStart = controller.getState().sourceStart;
    await controller.next();
    const state = controller.getState();
    expect(state.current?.trackId).toBe("t3");
    expect(player.calls.length).toBe(before);
    expect(state.sourceStart).toBe(sourceStart);
    expect(state.source).toEqual(source);
  });

  it("does nothing on next at the last track when no suggestions are loaded", async () => {
    const empty = setup();
    empty.controller.setAutoplay(true);
    await empty.controller.playList(list, 2, source);
    empty.controller.setSuggestions("t3", []);
    const emptyBefore = empty.player.calls.length;
    await empty.controller.next();
    expect(empty.controller.getState().current?.trackId).toBe("t3");
    expect(empty.player.calls.length).toBe(emptyBefore);

    const none = setup();
    none.controller.setAutoplay(true);
    await none.controller.playList(list, 2, source);
    const noneBefore = none.player.calls.length;
    await none.controller.next();
    expect(none.controller.getState().current?.trackId).toBe("t3");
    expect(none.player.calls.length).toBe(noneBefore);
  });

  it("moves to the next track of the queue on next before the last, with autoplay on and suggestions loaded", async () => {
    const { controller } = setup();
    controller.setAutoplay(true);
    await controller.playList(list, 0, source);
    controller.setSuggestions("t1", suggested);
    await controller.next();
    const state = controller.getState();
    expect(state.current?.trackId).toBe("t2");
    expect(state.source).toEqual(source);
    expect(state.queue.map((t) => t.trackId)).toEqual(["t1", "t2", "t3"]);
  });

  it("starts the suggestions on next at the last track with repeat one on", async () => {
    const { controller } = setup();
    controller.setAutoplay(true);
    await controller.playList(list, 2, source);
    controller.setSuggestions("t3", suggested);
    controller.setRepeatOne(true);
    await controller.next();
    expect(controller.getState().current?.trackId).toBe("s1");
  });

  it("starts the suggestions on next after the list ended before they loaded", async () => {
    const { controller, player } = setup();
    controller.setAutoplay(true);
    await controller.playList(list, 2, source);
    await ended(player, 1);
    expect(controller.getState().status).toBe("paused");
    controller.setSuggestions("t3", suggested);
    await controller.next();
    const state = controller.getState();
    expect(state.current?.trackId).toBe("s1");
    expect(state.source).toEqual({ kind: "track", id: "t3", name: "Song t3" });
  });

  it("does nothing on next while idle with autoplay on", async () => {
    const { controller, player } = setup();
    controller.setAutoplay(true);
    await controller.next();
    const state = controller.getState();
    expect(state.current).toBeNull();
    expect(state.index).toBe(-1);
    expect(player.calls).toEqual([]);
  });
});

describe("seed and sourceStart", () => {
  it("keeps the tapped track as the seed while the source advances, replaces it on the next playList and clears it on stop", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 1, source);
    expect(controller.getState().seed?.trackId).toBe("t2");
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().current?.trackId).toBe("t3");
    expect(controller.getState().seed?.trackId).toBe("t2");
    await controller.playList(list, 0, source);
    expect(controller.getState().seed?.trackId).toBe("t1");
    controller.stop();
    expect(controller.getState().seed).toBeNull();
  });

  it("keeps the tapped track as the seed with shuffle on", async () => {
    const { controller } = setup(() => 0);
    controller.setShuffle(true);
    await controller.playList(list, 1, source);
    expect(controller.getState().seed?.trackId).toBe("t2");
    expect(controller.getState().current?.trackId).toBe("t2");
  });

  it("bumps sourceStart on every playList and autoplay start, keeps it on next, skipTo, shuffle and repeat, and zeroes it after stop", async () => {
    const { controller, player } = setup();
    controller.setAutoplay(true);
    expect(controller.getState().sourceStart).toBe(0);
    await controller.playList(list, 0, source);
    expect(controller.getState().sourceStart).toBe(1);
    await controller.next();
    await controller.skipTo(0);
    controller.setShuffle(true);
    controller.setShuffle(false);
    controller.setRepeatOne(true);
    controller.setRepeatOne(false);
    expect(controller.getState().sourceStart).toBe(1);
    controller.setSuggestions("t1", suggested);
    await controller.skipTo(2);
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().sourceStart).toBe(2);
    controller.stop();
    expect(controller.getState().sourceStart).toBe(0);
  });
});

describe("suggestions wanted", () => {
  const wanted = (c: ReturnType<typeof setup>["controller"]) => c.getState().suggestionsWanted;

  it("is not wanted when a source of several tracks starts", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    expect(wanted(controller)).toBe(false);
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().current?.trackId).toBe("t2");
    expect(wanted(controller)).toBe(false);
  });

  it("is wanted once the last track starts", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    player.emit({ type: "ended" });
    await flush();
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().current?.trackId).toBe("t3");
    expect(wanted(controller)).toBe(true);
  });

  it("is wanted when next or skipTo reaches the last position", async () => {
    const viaNext = setup();
    await viaNext.controller.playList(list, 1, source);
    await viaNext.controller.next();
    expect(wanted(viaNext.controller)).toBe(true);

    const viaSkip = setup();
    await viaSkip.controller.playList(list, 0, source);
    await viaSkip.controller.skipTo(2);
    expect(wanted(viaSkip.controller)).toBe(true);
  });

  it("is wanted at once for a one-track source", async () => {
    const { controller } = setup();
    await controller.playList([track("t1")], 0, source);
    expect(wanted(controller)).toBe(true);
  });

  it("is wanted when the tab asks, and stays wanted", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    controller.wantSuggestions();
    expect(wanted(controller)).toBe(true);
    player.emit({ type: "ended" });
    await flush();
    await controller.next();
    controller.setRepeatOne(true);
    expect(controller.getState().current?.trackId).toBe("t3");
    expect(wanted(controller)).toBe(true);
  });

  it("ignores the ask when idle", async () => {
    const { controller } = setup();
    let notified = 0;
    controller.subscribe(() => {
      notified += 1;
    });
    controller.wantSuggestions();
    expect(wanted(controller)).toBe(false);
    await controller.playList(list, 0, source);
    controller.stop();
    const seen = notified;
    controller.wantSuggestions();
    expect(wanted(controller)).toBe(false);
    expect(notified).toBe(seen);
  });

  it("is not wanted again after a new source starts", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    controller.wantSuggestions();
    await controller.playList(list, 0, { kind: "album", id: "a2", name: "Other" });
    expect(wanted(controller)).toBe(false);

    controller.setAutoplay(true);
    controller.setSuggestions("t1", suggested.slice(0, 2));
    controller.wantSuggestions();
    player.emit({ type: "ended" });
    await flush();
    player.emit({ type: "ended" });
    await flush();
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().current?.trackId).toBe("s1");
    expect(wanted(controller)).toBe(false);
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().current?.trackId).toBe("s2");
    expect(wanted(controller)).toBe(true);
  });

  it("is wanted when shuffle off puts the playing track at the last position", async () => {
    const { controller, player } = setup(() => 0);
    controller.setShuffle(true);
    await controller.playList(list, 0, source);
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().current?.trackId).toBe("t3");
    expect(wanted(controller)).toBe(false);
    controller.setShuffle(false);
    expect(controller.getState().index).toBe(2);
    expect(wanted(controller)).toBe(true);
  });

  it("with shuffle on, is wanted only at the last position of the shuffled order", async () => {
    const { controller, player } = setup(() => 0);
    controller.setShuffle(true);
    await controller.playList(list, 0, source);
    expect(wanted(controller)).toBe(false);
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().index).toBe(1);
    expect(wanted(controller)).toBe(false);
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState().index).toBe(2);
    expect(wanted(controller)).toBe(true);
  });

  it("is false after stop", async () => {
    const { controller } = setup();
    await controller.playList([track("t1")], 0, source);
    controller.stop();
    expect(wanted(controller)).toBe(false);
  });
});

const REAL = 136.9;
const BACKEND = 137;
const ENGINE = 273.8;

const timed = (id: string): PlayableTrack => ({ ...track(id), durationSeconds: BACKEND });
const timedList = ["t1", "t2", "t3"].map(timed);

function answerReal(streams: ReturnType<typeof createFakeStreams>, ids: readonly string[]) {
  for (const id of ids) {
    streams.answer(id, { kind: "resolved", url: `test://audio/${id}`, durationSeconds: REAL });
  }
}

const listens = (c: ReturnType<typeof setup>["controller"]) => c.getState().listen;

describe("effective duration", () => {
  it("is the stream's duration, and an engine progress with another one does not change it", async () => {
    const { controller, player, streams } = setup(undefined, { durationSeconds: ENGINE });
    answerReal(streams, ["t1"]);
    await controller.playList(timedList, 0, source);
    player.advance(1);
    expect(controller.getState().durationSeconds).toBe(REAL);
  });

  it("is the backend's when the stream carries none", async () => {
    const { controller, player } = setup(undefined, { durationSeconds: ENGINE });
    await controller.playList(timedList, 0, source);
    player.advance(1);
    expect(controller.getState().durationSeconds).toBe(BACKEND);
  });

  it("is the engine's when neither is known", async () => {
    const { controller, player } = setup(undefined, { durationSeconds: ENGINE });
    await controller.playList([{ ...track("t1"), durationSeconds: null }], 0, source);
    expect(controller.getState().durationSeconds).toBeNull();
    player.advance(1);
    expect(controller.getState().durationSeconds).toBe(ENGINE);
  });

  it("is the backend's while the stream resolves", async () => {
    const { controller, streams } = setup();
    const settle = streams.hold("t1");
    const pending = controller.playList(timedList, 0, source);
    expect(controller.getState().durationSeconds).toBe(BACKEND);
    settle({ kind: "resolved", url: "test://audio/t1", durationSeconds: REAL });
    await pending;
    expect(controller.getState().durationSeconds).toBe(REAL);
  });

  it("clamps a seek to the effective duration", async () => {
    const { controller, player, streams } = setup(undefined, { durationSeconds: ENGINE });
    answerReal(streams, ["t1"]);
    await controller.playList(timedList, 0, source);
    player.advance(1);
    await controller.seek(999);
    expect(controller.getState().positionSeconds).toBe(REAL);
    expect(player.calls.at(-1)).toEqual({ type: "seek", seconds: REAL });
  });
});

describe("iOS-style engine: doubled duration, ended only at it", () => {
  const ios = () => {
    const ctx = setup(undefined, { durationSeconds: ENGINE, endsAtSeconds: ENGINE });
    answerReal(ctx.streams, ["t1", "t2", "t3", "s1"]);
    return ctx;
  };
  const reachEnd = (player: ReturnType<typeof createFakePlayer>) => {
    player.advance(136);
    player.advance(0.9);
  };

  it("ends at the real duration, starts the next track and keeps the engine", async () => {
    const { controller, player } = ios();
    await controller.playList(timedList, 0, source);
    const before = listens(controller);
    reachEnd(player);
    await flush();
    expect(controller.getState().current?.trackId).toBe("t2");
    expect(loads(player.calls)).toEqual(["test://audio/t1", "test://audio/t2"]);
    const types = player.calls.map((c) => c.type);
    expect(types.indexOf("pause")).toBeGreaterThan(types.indexOf("load"));
    expect(types.indexOf("pause")).toBeLessThan(types.lastIndexOf("load"));
    expect(types).not.toContain("unload");
    expect(listens(controller)).toBe(before + 1);
  });

  it("ignores the engine's late ended", async () => {
    const { controller, player } = ios();
    await controller.playList(timedList, 0, source);
    reachEnd(player);
    const calls = player.calls.length;
    player.emit({ type: "ended" });
    await flush();
    expect(player.calls.slice(calls).map((c) => c.type)).toEqual(["load", "play"]);
    expect(controller.getState().current?.trackId).toBe("t2");
    expect(loads(player.calls)).toEqual(["test://audio/t1", "test://audio/t2"]);
  });

  it("replays at the real duration with repeat one, and can end again", async () => {
    const { controller, player } = ios();
    await controller.playList(timedList, 0, source);
    controller.setRepeatOne(true);
    const before = listens(controller);
    reachEnd(player);
    await flush();
    expect(player.calls.slice(-2)).toEqual([{ type: "seek", seconds: 0 }, { type: "play" }]);
    expect(controller.getState().current?.trackId).toBe("t1");
    expect(listens(controller)).toBe(before + 1);
    reachEnd(player);
    await flush();
    expect(player.calls.filter((c) => c.type === "seek")).toHaveLength(2);
    expect(listens(controller)).toBe(before + 2);
  });

  it("starts the suggestions at the real duration with autoplay on at the last track", async () => {
    const { controller, player } = ios();
    await controller.playList(timedList, 2, source);
    controller.setAutoplay(true);
    controller.setSuggestions("t3", [timed("s1")]);
    reachEnd(player);
    await flush();
    const state = controller.getState();
    expect(state.current?.trackId).toBe("s1");
    expect(state.source?.kind).toBe("track");
    const types = player.calls.map((c) => c.type);
    expect(types.indexOf("pause")).toBeLessThan(types.lastIndexOf("load"));
    expect(loads(player.calls).at(-1)).toBe("test://audio/s1");
  });

  it("stops at the real duration with autoplay off at the last track", async () => {
    const { controller, player } = ios();
    await controller.playList(timedList, 2, source);
    reachEnd(player);
    await flush();
    const state = controller.getState();
    expect(state.status).toBe("paused");
    expect(state.positionSeconds).toBe(0);
    expect(player.calls.map((c) => c.type)).toEqual(expect.arrayContaining(["pause", "seek"]));
    expect(player.calls.at(-1)).toEqual({ type: "seek", seconds: 0 });
    player.emit({ type: "ended" });
    await flush();
    expect(controller.getState()).toBe(state);
  });
});

describe("Android-style engine: real duration, ended on time", () => {
  const android = () => {
    const ctx = setup(undefined, { durationSeconds: REAL, endsAtSeconds: REAL });
    answerReal(ctx.streams, ["t1", "t2", "t3"]);
    return ctx;
  };

  it("ends exactly once when the position end and ended arrive together", async () => {
    const { controller, player } = android();
    await controller.playList(timedList, 0, source);
    const before = listens(controller);
    player.advance(136);
    player.advance(0.9);
    player.emit({ type: "ended" });
    await flush();
    expect(loads(player.calls)).toEqual(["test://audio/t1", "test://audio/t2"]);
    expect(listens(controller)).toBe(before + 1);
  });

  it("ends exactly once when ended comes before the position reaches the duration", async () => {
    const ctx = setup(undefined, { durationSeconds: BACKEND, endsAtSeconds: 136 });
    const { controller, player } = ctx;
    await controller.playList(timedList, 0, source);
    const before = listens(controller);
    player.advance(136);
    await flush();
    expect(loads(player.calls)).toEqual(["test://audio/t1", "test://audio/t2"]);
    expect(listens(controller)).toBe(before + 1);
  });

  it("replays once with repeat one when ended follows the position end", async () => {
    const { controller, player } = android();
    await controller.playList(timedList, 0, source);
    controller.setRepeatOne(true);
    const before = listens(controller);
    player.advance(136);
    player.advance(0.9);
    player.emit({ type: "ended" });
    await flush();
    expect(listens(controller)).toBe(before + 1);
    expect(player.calls.filter((c) => c.type === "seek")).toHaveLength(1);
  });

  it("pauses once at the last track", async () => {
    const { controller, player } = android();
    await controller.playList(timedList, 2, source);
    const before = listens(controller);
    player.advance(136);
    player.advance(0.9);
    player.emit({ type: "ended" });
    await flush();
    expect(player.calls.filter((c) => c.type === "pause")).toHaveLength(1);
    expect(listens(controller)).toBe(before + 1);
  });
});

const lockTrack = (id: string, durationSeconds: number | null): PlayableTrack => ({
  ...track(id),
  artists: [
    { id: "ar1", name: "First" },
    { id: "ar2", name: "Second" },
  ],
  image: { small: "s", medium: "m", large: "l", color: "#000000" },
  durationSeconds,
});

describe("lock screen", () => {
  const lockList = [lockTrack("t1", 200), lockTrack("t2", 200)];
  const info = (id: string, durationSeconds: number | null) => ({
    title: `Song ${id}`,
    artists: ["First", "Second"],
    album: "Album",
    artworkUrl: "l",
    durationSeconds,
  });

  it("shows the track after it loads, with the stream's duration", async () => {
    const { controller, player, streams } = setup();
    streams.answer("t1", { kind: "resolved", url: "test://audio/t1", durationSeconds: 137 });
    const settle = streams.hold("t1");
    const pending = controller.playList(lockList, 0, source);
    expect(player.nowPlaying).toHaveLength(0);
    settle({ kind: "resolved", url: "test://audio/t1", durationSeconds: 137 });
    await pending;
    expect(player.nowPlaying).toEqual([info("t1", 137)]);
  });

  it("falls back to the backend's duration, and to null without either", async () => {
    const { controller, player } = setup();
    await controller.playList(lockList, 0, source);
    expect(player.nowPlaying.at(-1)).toEqual(info("t1", 200));
    await controller.playList([lockTrack("t9", null)], 0, source);
    expect(player.nowPlaying.at(-1)).toEqual(info("t9", null));
  });

  it("leaves the artwork and album out when the track has none", async () => {
    const { controller, player } = setup();
    await controller.playList([{ ...lockTrack("t1", 200), image: null, album: null }], 0, source);
    expect(player.nowPlaying.at(-1)).toMatchObject({ album: null, artworkUrl: null });
  });

  it("updates it on the next track without clearing it in between", async () => {
    const { controller, player } = setup();
    await controller.playList(lockList, 0, source);
    await controller.next();
    expect(player.nowPlaying).toEqual([info("t1", 200), info("t2", 200)]);
  });

  it("clears it at the end of the list", async () => {
    const { controller, player } = setup();
    await controller.playList(lockList, 1, source);
    player.emit({ type: "ended" });
    await flush();
    expect(player.nowPlaying.at(-1)).toBeNull();
  });

  it("clears it on a player error", async () => {
    const { controller, player } = setup();
    await controller.playList(lockList, 0, source);
    player.emit({ type: "error", message: "boom" });
    expect(player.nowPlaying.at(-1)).toBeNull();
  });

  it("clears it when a start is cancelled while resolving", async () => {
    const { controller, player, streams } = setup();
    await controller.playList(lockList, 0, source);
    const settle = streams.hold("t2");
    const pending = controller.next();
    await controller.toggle();
    expect(player.nowPlaying.at(-1)).toBeNull();
    settle({ kind: "resolved", url: "test://audio/t2" });
    await pending;
    expect(player.nowPlaying.at(-1)).toBeNull();
  });

  it("shows it again on retry after a failure", async () => {
    const { controller, player, streams } = setup();
    streams.answer("t1", { kind: "failure", cause: "network" });
    await controller.playList(lockList, 0, source);
    expect(player.nowPlaying).toEqual([null]);
    streams.answer("t1", { kind: "resolved", url: "test://audio/t1" });
    await controller.retry();
    expect(player.nowPlaying.at(-1)).toEqual(info("t1", 200));
  });
});

describe("remote next and previous", () => {
  const remote = async (
    player: ReturnType<typeof setup>["player"],
    type: "remoteNext" | "remotePrevious",
  ) => {
    player.emit({ type });
    await flush();
  };

  it("remote next starts the next track like next", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    await remote(player, "remoteNext");
    expect(controller.getState().current?.trackId).toBe("t2");
    expect(loads(player.calls)).toEqual(["test://audio/t1", "test://audio/t2"]);
  });

  it("remote next at the last track starts the suggestions with autoplay on, and does nothing with it off", async () => {
    const on = setup();
    on.controller.setAutoplay(true);
    await on.controller.playList(list, 2, source);
    on.controller.setSuggestions("t3", suggested);
    await remote(on.player, "remoteNext");
    expect(on.controller.getState().current?.trackId).toBe("s1");
    const off = setup();
    await off.controller.playList(list, 2, source);
    off.controller.setSuggestions("t3", suggested);
    await remote(off.player, "remoteNext");
    expect(off.controller.getState().current?.trackId).toBe("t3");
    expect(loads(off.player.calls)).toEqual(["test://audio/t3"]);
  });

  it("remote next with repeat one moves on, like the button", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 0, source);
    controller.setRepeatOne(true);
    await remote(player, "remoteNext");
    expect(controller.getState().current?.trackId).toBe("t2");
  });

  it("remote previous restarts after the threshold and goes back before it", async () => {
    const { controller, player } = setup();
    await controller.playList(list, 1, source);
    player.advance(PREVIOUS_RESTARTS_AFTER_SECONDS + 1);
    await remote(player, "remotePrevious");
    expect(player.calls.at(-1)).toEqual({ type: "seek", seconds: 0 });
    expect(controller.getState().current?.trackId).toBe("t2");
    const early = setup();
    await early.controller.playList(list, 1, source);
    early.player.advance(1);
    await remote(early.player, "remotePrevious");
    expect(early.controller.getState().current?.trackId).toBe("t1");
    expect(loads(early.player.calls)).toEqual(["test://audio/t2", "test://audio/t1"]);
  });

  it("remote next while the next track resolves moves on from it", async () => {
    const { controller, player, streams } = setup();
    await controller.playList(list, 0, source);
    const settle = streams.hold("t2");
    const pending = controller.next();
    await remote(player, "remoteNext");
    expect(controller.getState().current?.trackId).toBe("t3");
    settle({ kind: "resolved", url: "test://audio/t2" });
    await pending;
    expect(loads(player.calls)).toEqual(["test://audio/t1", "test://audio/t3"]);
  });

  it("remote events are ignored when idle", async () => {
    const { controller, player } = setup();
    await remote(player, "remoteNext");
    await remote(player, "remotePrevious");
    expect(player.calls).toEqual([]);
    expect(controller.getState().status).toBe("idle");
  });
});

describe("unavailable track", () => {
  const unavailableAnswer = {
    kind: "failure",
    cause: "unplayable",
    unplayableReason: UNAVAILABLE_REASON,
  } as const;

  it("skips an unavailable track to the next one and remembers it", async () => {
    const { controller, streams, player, unavailable } = setup();
    streams.answer("t1", unavailableAnswer);
    const seen: { status: string; reason: string | null }[] = [];
    controller.subscribe(() => {
      const s = controller.getState();
      seen.push({ status: s.status, reason: s.failureUnplayableReason });
    });
    await controller.playList(list, 0, source);
    player.advance(1);
    const state = controller.getState();
    expect(state.current?.trackId).toBe("t2");
    expect(state.status).toBe("playing");
    expect(unavailable.mark).toHaveBeenCalledWith("t1");
    expect(loads(player.calls)).toEqual(["test://audio/t2"]);
    const failedAt = seen.findIndex((s) => s.status === "failed");
    expect(seen[failedAt]?.reason).toBe(UNAVAILABLE_REASON);
    expect(seen.slice(failedAt + 1).some((s) => s.status === "loading")).toBe(true);
  });

  it.each([
    { name: "timeout", answer: { kind: "failure", cause: "timeout" } },
    { name: "network", answer: { kind: "failure", cause: "network" } },
    {
      name: "not_playable",
      answer: { kind: "failure", cause: "unplayable", unplayableReason: "not_playable" },
    },
    {
      name: "no_format",
      answer: { kind: "failure", cause: "unplayable", unplayableReason: "no_format" },
    },
  ] as const)("keeps a $name failure failed with retry", async ({ answer }) => {
    const { controller, streams, unavailable } = setup();
    streams.answer("t1", answer);
    await controller.playList(list, 0, source);
    const state = controller.getState();
    expect(state.status).toBe("failed");
    expect(state.current?.trackId).toBe("t1");
    expect(streams.calls).toEqual(["t1"]);
    expect(unavailable.mark).not.toHaveBeenCalled();
  });

  it("ends as at the end of the queue when every remaining track is unavailable", async () => {
    const { controller, streams, player, unavailable } = setup();
    streams.answer("t2", unavailableAnswer);
    streams.answer("t3", unavailableAnswer);
    await controller.playList(list, 1, source);
    await flush();
    const state = controller.getState();
    expect(state.status).toBe("paused");
    expect(state.positionSeconds).toBe(0);
    expect(state.current?.trackId).toBe("t3");
    expect(streams.calls).toEqual(["t2", "t3"]);
    expect(unavailable.mark.mock.calls).toEqual([["t2"], ["t3"]]);
    expect(player.nowPlaying.at(-1)).toBeNull();
  });

  it("starts the suggestions when the unavailable track is the last one and autoplay is on", async () => {
    const { controller, streams } = setup();
    controller.setAutoplay(true);
    const settle = streams.hold("t3");
    const starting = controller.playList(list, 2, source);
    controller.setSuggestions("t3", suggested.slice(0, 2));
    settle(unavailableAnswer);
    await starting;
    await flush();
    const state = controller.getState();
    expect(state.current?.trackId).toBe("s1");
    expect(state.source).toEqual({ kind: "track", id: "t3", name: "Song t3" });
  });

  it("plays from the first position after a list ended on an unavailable track", async () => {
    const { controller, streams, player } = setup();
    streams.answer("t3", unavailableAnswer);
    await controller.playList(list, 2, source);
    expect(controller.getState().status).toBe("paused");
    streams.answer("t3", { kind: "resolved", url: "test://audio/t3" });
    await controller.toggle();
    await flush();
    player.advance(1);
    expect(controller.getState().current?.trackId).toBe("t1");
    expect(controller.getState().status).toBe("playing");
    expect(loads(player.calls)).toEqual(["test://audio/t1"]);
  });

  it("skips with repeat one on without replaying the unavailable track", async () => {
    const { controller, streams } = setup();
    controller.setRepeatOne(true);
    streams.answer("t1", unavailableAnswer);
    await controller.playList(list, 0, source);
    expect(controller.getState().current?.trackId).toBe("t2");
    expect(streams.calls).toEqual(["t1", "t2"]);
  });
});

describe("setImageColors", () => {
  const painted = list.map((t) => ({ ...t, image: tiers(t.trackId, null) }));
  const colors = new Map(painted.map((t, i) => [t.image.small, `#00000${String(i)}`]));
  const colorsOf = (tracks: readonly PlayableTrack[]) => tracks.map((t) => t.image?.color);

  it("fills the current track, the queue and the seed without touching the engine", async () => {
    const { controller, player } = setup();
    await controller.playList(painted, 0, source);
    player.advance(1);
    const before = controller.getState();
    const calls = [...player.calls];
    const shown = player.nowPlaying.length;
    controller.setImageColors(colors);
    const after = controller.getState();
    expect(after.current?.image?.color).toBe("#000000");
    expect(after.seed?.image?.color).toBe("#000000");
    expect(colorsOf(after.queue)).toEqual(["#000000", "#000001", "#000002"]);
    for (const key of ["status", "positionSeconds", "listen", "sourceStart"] as const) {
      expect(after[key]).toBe(before[key]);
    }
    expect(player.calls).toEqual(calls);
    expect(player.nowPlaying).toHaveLength(shown);
  });

  it("keeps the colors after next and after shuffle on and off", async () => {
    const { controller } = setup(() => 0);
    await controller.playList(painted, 0, source);
    controller.setImageColors(colors);
    await controller.next();
    expect(controller.getState().current?.image?.color).toBe("#000001");
    controller.setShuffle(true);
    expect(controller.getState().queue.every((t) => t.image?.color != null)).toBe(true);
    controller.setShuffle(false);
    expect(colorsOf(controller.getState().queue)).toEqual(["#000000", "#000001", "#000002"]);
  });

  it("notifies no one when nothing matches or when idle", async () => {
    const { controller } = setup();
    const listener = vi.fn();
    controller.subscribe(listener);
    controller.setImageColors(colors);
    expect(listener).not.toHaveBeenCalled();
    await controller.playList(painted, 0, source);
    listener.mockClear();
    controller.setImageColors(new Map([["test://other", "#111111"]]));
    expect(listener).not.toHaveBeenCalled();
  });
});
