// INFO: the playback controller: the queue, the play order (shuffle), repeat one, the current track, a jump to a position of the queue, a rename or a swap of the current source, the seed of the source with its suggestions, the missing colors of the queued images filled in without touching the engine, autoplay at the end of the queue and on next at the last track, whether the source's suggestions are wanted (its last track started or the up next tab asked) and the status over the player port; the effective duration of the current track (the stream's, else the backend's, else the engine's) and the end of a track at it, once, whichever of the position or the engine's ended comes first; the lock screen info after each load with the effective duration, cleared when nothing plays; the lock screen's next and previous as the buttons'; the engine paused, not unloaded, between tracks; an unavailable track (the resolver's `UNAVAILABLE_REASON`) reported as failed, remembered in the unavailable store and skipped to the next track or the end of the queue; an immutable snapshot plus subscribe.
import { withColor, type ImageTiers } from "../domain/image.ts";
import type { TrackArtistRef } from "../domain/search.ts";
import type { LogPort } from "../ports/log.ts";
import type { NowPlaying, PlayerEvent, PlayerPort } from "../ports/player.ts";
import type { UnavailableTracks } from "./unavailableTracks.ts";

export interface PlayableTrack {
  readonly trackId: string;
  readonly title: string;
  readonly artists: readonly TrackArtistRef[];
  // The album as POST /plays takes it; null when the screen has none, and then no play is registered.
  readonly album: string | null;
  readonly albumId: string | null;
  // The thumbnail_url the write routes take (likes, plays, playlist adds); never drawn.
  readonly coverUrl: string | null;
  // The tiers the screens draw: large in the player, small in rows and the mini player, and the backend's color for the player and mini player background (filled in later when it arrives, setImageColors); null draws the placeholder.
  readonly image: ImageTiers | null;
  readonly durationSeconds: number | null;
}

export interface PlaybackSource {
  // playlist is one of the caller's own; genre_playlist a curated genre playlist; liked the liked songs; ai an AI playlist of the chat not saved yet (id: its id in the unsaved store, which becomes the saved playlist's id, under playlist, once it is saved; name: its title).
  readonly kind:
    "album" | "playlist" | "genre_playlist" | "liked" | "artist" | "search" | "track" | "ai";
  // The album, playlist, genre playlist or artist id; "liked" for liked; the query for search; the track id whose suggestions or related songs play.
  readonly id: string;
  // The album, playlist or artist name; the query for search; the track title for track.
  readonly name: string;
}

export type StreamFailureCause = "unplayable" | "timeout" | "network" | "invalid_response";

// Why a stream answer is unplayable, defined by the app: never the provider's status text.
export type UnplayableReason = "login_required" | "not_playable" | "no_format";

// The unplayable reason after which the controller skips the track and remembers it as unavailable on this device; every other failure stays failed with retry.
export const UNAVAILABLE_REASON: UnplayableReason = "login_required";

export type StreamResolution =
  | {
      readonly kind: "resolved";
      readonly url: string;
      // The chosen format's duration in seconds; absent when the answer does not carry it.
      readonly durationSeconds?: number;
    }
  | {
      readonly kind: "failure";
      readonly cause: StreamFailureCause;
      // Only an unplayable failure for a non-2xx answer carries it.
      readonly httpStatus?: number;
      // Only an unplayable failure for a 2xx answer carries it: refused twice, refused without stream data, or no format for the platform.
      readonly unplayableReason?: UnplayableReason;
    };

export interface StreamResolver {
  // Never rejects: every failure, a timeout included, is a failure value.
  resolve(trackId: string): Promise<StreamResolution>;
}

export type PlaybackStatus = "idle" | "loading" | "playing" | "paused" | "failed";
export type PlaybackFailure = StreamFailureCause | "playback";

export interface PlaybackState {
  // In play order.
  readonly queue: readonly PlayableTrack[];
  // -1 when idle.
  readonly index: number;
  readonly current: PlayableTrack | null;
  readonly source: PlaybackSource | null;
  readonly status: PlaybackStatus;
  readonly failure: PlaybackFailure | null;
  // The HTTP status of an unplayable stream answer; null for every other failure and when not failed.
  readonly failureHttpStatus: number | null;
  // Why the stream answer was unplayable; null for every other failure and when not failed.
  readonly failureUnplayableReason: UnplayableReason | null;
  readonly positionSeconds: number;
  readonly durationSeconds: number | null;
  readonly shuffle: boolean;
  readonly repeatOne: boolean;
  // Bumped on every track start, every repeat-one replay and when the list ends; 0 when idle. A seek keeps it.
  readonly listen: number;
  // The track the current source started on; its up next suggestions belong to the whole source. null when idle.
  readonly seed: PlayableTrack | null;
  // Bumped on every source start (a playList, or autoplay starting the suggestions); 0 when idle.
  readonly sourceStart: number;
  // True once the current source's suggestions are wanted: its last track started, or the up next tab asked; false when a source starts and when idle.
  readonly suggestionsWanted: boolean;
}

export interface PlaybackController {
  // Properties, not methods: a screen hands them to useSyncExternalStore unbound.
  getState: () => PlaybackState;
  subscribe: (listener: () => void) => () => void;
  playList(tracks: readonly PlayableTrack[], index: number, source: PlaybackSource): Promise<void>;
  toggle(): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  // Plays the track at a position of the play order (state.queue); an idle controller or a position out of range is logged and ignored.
  skipTo(position: number): Promise<void>;
  seek(seconds: number): Promise<void>;
  setShuffle(on: boolean): void;
  setRepeatOne(on: boolean): void;
  retry(): Promise<void>;
  stop(): void;
  // Renames the current source when it is this list (after an edit); the queue, the track and the status are kept, and any other source is left alone.
  renameSource(
    list: { readonly kind: PlaybackSource["kind"]; readonly id: string },
    name: string,
  ): void;
  // Swaps the current source for another when it is this list (an unsaved AI playlist that was saved); the queue, the track, the status, the seed and sourceStart are kept, and any other source is left alone.
  replaceSource(
    list: { readonly kind: PlaybackSource["kind"]; readonly id: string },
    next: PlaybackSource,
  ): void;
  // The suggestions of the current source, in the order the up next tab shows them; dropped unless seedTrackId is the current seed.
  setSuggestions(seedTrackId: string, tracks: readonly PlayableTrack[]): void;
  // Fills the missing colors of the queued tracks and the seed (by their image's small url); nothing else changes, the suggestions included.
  setImageColors(colors: ReadonlyMap<string, string>): void;
  // Whether the end of the queue plays the suggestions. Off until the stored setting is applied.
  setAutoplay(on: boolean): void;
  // Marks the current source's suggestions as wanted (the up next tab is open); ignored when idle.
  wantSuggestions(): void;
}

export const PREVIOUS_RESTARTS_AFTER_SECONDS = 3;

// One progress tick of the player adapter (100 ms): a track ends when its position is this close to its duration.
export const END_TOLERANCE_SECONDS = 0.1;

const positive = (seconds: number | null | undefined): number | null =>
  seconds !== null && seconds !== undefined && Number.isFinite(seconds) && seconds > 0
    ? seconds
    : null;

const nowPlaying = (track: PlayableTrack, durationSeconds: number | null): NowPlaying => ({
  title: track.title,
  artists: track.artists.map((artist) => artist.name),
  album: track.album,
  artworkUrl: track.image?.large ?? null,
  durationSeconds,
});

const IDLE: PlaybackState = Object.freeze({
  queue: [],
  index: -1,
  current: null,
  source: null,
  status: "idle",
  failure: null,
  failureHttpStatus: null,
  failureUnplayableReason: null,
  positionSeconds: 0,
  durationSeconds: null,
  shuffle: false,
  repeatOne: false,
  listen: 0,
  seed: null,
  sourceStart: 0,
  suggestionsWanted: false,
});

export function createPlaybackController(deps: {
  player: PlayerPort;
  streams: StreamResolver;
  log: LogPort;
  unavailable: Pick<UnavailableTracks, "mark">;
  // Injected so shuffle is deterministic in tests.
  random?: () => number;
}): PlaybackController {
  const { player, streams, log } = deps;
  const random = deps.random ?? Math.random;
  const listeners = new Set<() => void>();

  let state: PlaybackState = IDLE;
  // The tracks as tapped, and the play order as positions into them.
  let original: readonly PlayableTrack[] = [];
  let order: readonly number[] = [];
  // Bumped on every track start; a result of an older one is dropped.
  let generation = 0;
  // True once the engine holds the current track's source.
  let loaded = false;
  let endedGeneration = -1;
  // The current track's duration from the stream, else the backend; the engine's is used only when this is null (iOS reports twice the real one for fragmented MP4).
  let knownDuration: number | null = null;
  let listens = 0;
  const nextListen = (): number => (listens += 1);
  let suggestions: readonly PlayableTrack[] = [];
  let autoplay = false;
  let sources = 0;
  const nextSource = (): number => (sources += 1);

  const update = (patch: Partial<PlaybackState>): void => {
    state = Object.freeze({ ...state, ...patch });
    for (const listener of [...listeners]) listener();
  };

  const trackAt = (position: number): PlayableTrack | null => {
    const at = order[position];
    return at === undefined ? null : (original[at] ?? null);
  };

  const shuffledOrder = (first: number): number[] => {
    const rest = original.map((_, i) => i).filter((i) => i !== first);
    for (let i = rest.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const held = rest[i];
      const other = rest[j];
      if (held === undefined || other === undefined) continue;
      rest[i] = other;
      rest[j] = held;
    }
    return [first, ...rest];
  };

  // The end of the queue: with autoplay on and the source's suggestions loaded, they start as a new source under the seed's track source; else the list ends paused at position 0. Shared by a track's end and the skip of an unavailable last track; its first state update runs before any await.
  const finishQueue = async (): Promise<void> => {
    const seed = state.seed;
    if (autoplay && suggestions.length > 0 && seed !== null) {
      await start(suggestions, 0, { kind: "track", id: seed.trackId, name: seed.title });
      return;
    }
    endedGeneration = generation;
    player.pause();
    player.setNowPlaying(null);
    update({ status: "paused", positionSeconds: 0, listen: nextListen() });
    await player.seek(0);
  };

  const startAt = async (position: number): Promise<void> => {
    const track = trackAt(position);
    if (track === null) return;
    generation += 1;
    const mine = generation;
    // The engine is kept across tracks, so its audio session and lock screen survive a switch in the background; the next load replaces its source. It is paused again whenever the lock screen is cleared without a load, so the previous track cannot be resumed unseen.
    if (loaded) player.pause();
    loaded = false;
    knownDuration = positive(track.durationSeconds);
    update({
      queue: order.map((i) => original[i]).filter((t): t is PlayableTrack => t !== undefined),
      index: position,
      current: track,
      status: "loading",
      failure: null,
      failureHttpStatus: null,
      failureUnplayableReason: null,
      positionSeconds: 0,
      durationSeconds: knownDuration,
      listen: nextListen(),
      suggestionsWanted: state.suggestionsWanted || position === order.length - 1,
    });
    const resolution = await streams.resolve(track.trackId);
    if (mine !== generation) {
      log.debug("playback.stale_resolution", { trackId: track.trackId });
      return;
    }
    if (resolution.kind === "failure") {
      log.warn("playback.unplayable", { cause: resolution.cause, trackId: track.trackId });
      player.pause();
      player.setNowPlaying(null);
      update({
        status: "failed",
        failure: resolution.cause,
        failureHttpStatus: resolution.httpStatus ?? null,
        failureUnplayableReason: resolution.unplayableReason ?? null,
      });
      if (resolution.unplayableReason === UNAVAILABLE_REASON) {
        log.info("playback.unavailable_skip", { trackId: track.trackId });
        deps.unavailable.mark(track.trackId);
        // The failed state above was published, so the reporter reported it; moving on in the same turn keeps it off screen.
        void (state.index < state.queue.length - 1 ? startAt(state.index + 1) : finishQueue());
      }
      return;
    }
    knownDuration = positive(resolution.durationSeconds) ?? knownDuration;
    if (state.durationSeconds !== knownDuration) update({ durationSeconds: knownDuration });
    player.load(resolution.url);
    loaded = true;
    player.setNowPlaying(nowPlaying(track, knownDuration));
    player.play();
  };

  const seekTo = async (seconds: number): Promise<void> => {
    if (state.current === null || !loaded) return;
    const upper = state.durationSeconds;
    const clamped = Math.max(0, upper === null ? seconds : Math.min(seconds, upper));
    update({ positionSeconds: clamped });
    await player.seek(clamped);
  };

  const start = async (
    tracks: readonly PlayableTrack[],
    index: number,
    source: PlaybackSource,
  ): Promise<void> => {
    if (tracks.length === 0 || !Number.isInteger(index) || index < 0 || index >= tracks.length) {
      log.warn("playback.invalid_start", { length: tracks.length, index });
      return;
    }
    original = [...tracks];
    order = state.shuffle ? shuffledOrder(index) : original.map((_, i) => i);
    suggestions = [];
    update({
      source,
      seed: tracks[index] ?? null,
      sourceStart: nextSource(),
      suggestionsWanted: false,
    });
    await startAt(state.shuffle ? 0 : index);
  };

  // The end of the last track and next on it share this: with autoplay on and the source's suggestions loaded, they start as a new source under the seed's track source; false when nothing started.
  const autoplayFromLast = async (): Promise<boolean> => {
    const seed = state.seed;
    if (!autoplay || suggestions.length === 0 || seed === null) return false;
    await start(suggestions, 0, { kind: "track", id: seed.trackId, name: seed.title });
    return true;
  };

  const onEnded = async (): Promise<void> => {
    if (endedGeneration === generation) return;
    endedGeneration = generation;
    const mine = generation;
    if (state.repeatOne) {
      update({ listen: nextListen() });
      await seekTo(0);
      // Re-armed once the engine is back at 0: a late end of the pass that just ended (Android's ended one tick after the position end) must not replay twice.
      if (endedGeneration === mine) endedGeneration = -1;
      player.play();
      update({ status: "playing" });
      return;
    }
    if (state.index < state.queue.length - 1) {
      await startAt(state.index + 1);
      return;
    }
    await finishQueue();
  };

  const next = async (): Promise<void> => {
    if (state.current === null) return;
    if (state.index < state.queue.length - 1) {
      await startAt(state.index + 1);
      return;
    }
    await autoplayFromLast();
  };

  const previous = async (): Promise<void> => {
    if (state.current === null) return;
    if (state.positionSeconds > PREVIOUS_RESTARTS_AFTER_SECONDS || state.index === 0) {
      await seekTo(0);
      return;
    }
    await startAt(state.index - 1);
  };

  const onEvent = (event: PlayerEvent): void => {
    // The lock screen's commands work while a track resolves, like the buttons.
    if (event.type === "remoteNext") {
      void next();
      return;
    }
    if (event.type === "remotePrevious") {
      void previous();
      return;
    }
    if (!loaded || state.current === null) return;
    if (event.type === "progress") {
      const duration = knownDuration ?? positive(event.durationSeconds) ?? state.durationSeconds;
      update({
        positionSeconds: event.positionSeconds,
        durationSeconds: duration,
        status: event.buffering ? "loading" : event.playing ? "playing" : "paused",
      });
      // The engine's own end can come at a wrong duration (iOS): the track ends at the effective one.
      if (duration !== null && event.positionSeconds >= duration - END_TOLERANCE_SECONDS) {
        void onEnded();
      }
    } else if (event.type === "error") {
      log.warn("playback.player_error", { message: event.message });
      player.setNowPlaying(null);
      update({
        status: "failed",
        failure: "playback",
        failureHttpStatus: null,
        failureUnplayableReason: null,
      });
    } else {
      void onEnded();
    }
  };
  player.onEvent(onEvent);

  const restart = async (): Promise<void> => {
    if (state.current === null) return;
    await startAt(state.index);
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    playList: start,
    toggle: async () => {
      if (state.status === "playing" || state.status === "loading") {
        if (!loaded) {
          // Still resolving: cancel that start; playing again restarts the track.
          generation += 1;
          player.pause();
          player.setNowPlaying(null);
        } else {
          player.pause();
        }
        update({ status: "paused" });
      } else if (state.status === "paused") {
        if (endedGeneration === generation) {
          // Playing after the list ended: it restarts from position 0 of the current play order.
          await startAt(0);
        } else if (!loaded) {
          await restart();
        } else {
          player.play();
          update({ status: "playing" });
        }
      } else if (state.status === "failed") {
        await restart();
      }
    },
    next,
    previous,
    skipTo: async (position) => {
      if (
        state.current === null ||
        !Number.isInteger(position) ||
        position < 0 ||
        position >= state.queue.length
      ) {
        log.warn("playback.invalid_skip", { length: state.queue.length, position });
        return;
      }
      await startAt(position);
    },
    seek: seekTo,
    setShuffle: (on) => {
      if (on === state.shuffle) return;
      if (state.current === null) {
        update({ shuffle: on });
        return;
      }
      const at = order[state.index] ?? 0;
      if (on) {
        order = shuffledOrder(at);
        update({
          shuffle: true,
          index: 0,
          suggestionsWanted: state.suggestionsWanted || order.length === 1,
          queue: order.map((i) => original[i]).filter((t): t is PlayableTrack => t !== undefined),
        });
      } else {
        order = original.map((_, i) => i);
        update({
          shuffle: false,
          index: at,
          queue: original,
          suggestionsWanted: state.suggestionsWanted || at === order.length - 1,
        });
      }
    },
    setRepeatOne: (on) => {
      update({ repeatOne: on });
    },
    retry: restart,
    stop: () => {
      generation += 1;
      loaded = false;
      knownDuration = null;
      original = [];
      order = [];
      suggestions = [];
      player.setNowPlaying(null);
      player.unload();
      update({ ...IDLE, shuffle: state.shuffle, repeatOne: state.repeatOne });
    },
    renameSource: (list, name) => {
      const current = state.source;
      if (current === null) return;
      if (current.kind !== list.kind || current.id !== list.id || current.name === name) return;
      update({ source: { ...current, name } });
    },
    replaceSource: (list, next) => {
      const current = state.source;
      if (current?.kind !== list.kind || current.id !== list.id) return;
      update({ source: next });
    },
    setImageColors: (colors) => {
      const paint = (track: PlayableTrack): PlayableTrack => {
        const image = withColor(track.image, colors);
        return image === track.image ? track : { ...track, image };
      };
      const painted = original.map(paint);
      const seed = state.seed === null ? null : paint(state.seed);
      if (seed === state.seed && painted.every((track, i) => track === original[i])) return;
      original = painted;
      update({
        queue: order.map((i) => original[i]).filter((t): t is PlayableTrack => t !== undefined),
        current: trackAt(state.index),
        seed,
      });
    },
    setSuggestions: (seedTrackId, tracks) => {
      if (state.seed?.trackId !== seedTrackId) {
        log.debug("playback.stale_suggestions", { trackId: seedTrackId });
        return;
      }
      suggestions = [...tracks];
    },
    setAutoplay: (on) => {
      autoplay = on;
    },
    wantSuggestions: () => {
      if (state.seed === null || state.suggestionsWanted) return;
      update({ suggestionsWanted: true });
    },
  };
}
