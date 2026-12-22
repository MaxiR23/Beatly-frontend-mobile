// apps/mobile/test/helpers/core.tsx
//
// Test helper: builds a Core of inline port literals and renders a tree inside its providers.
//
// Tested:
// - Not a test itself; used by the screen, route and hook tests
//
// What is covered:
// apps/mobile/test/screens, apps/mobile/test/queries, apps/mobile/test/providers, apps/mobile/test/app
// (the AI history as an in-memory fake, the AI key service over an in-memory store and an inline http port, the AI chat as a recorded fake, the stateful likes mirror, credits, membership, add, create-with-track, remove and move fakes, the activity writes, a play and a recent, the playback controller over an inline player, the up next, lyrics and related fixtures and fakes, the profile and its update, recents, playlists, playlist detail, liked, genre header with its tracks, playlist track, library, library artist entry, library item, the saved read, add and remove, created playlist, genres, new releases, search album and artist fixtures and fakes, the in-memory storage, the unavailable tracks store (real, over the in-memory storage), the AI covers seen over it, a fake fill of the AI playlists' colors, the unsaved AI playlists store (real, over a null db), the list of faked service calls (apiCalls), the autoplay setting, the onboarding mark over the in-memory storage, the onboarding artists, similar artists (empty by default), completion and finish fakes with the recommendations generate and the full recommendations fixture,  the bug reports fixtures and fakes (including the triage fixtures with a reporter, the list and the status update), and the page builder)
//
import type {
  ActivityService,
  BugReport,
  BugReportWithReporter,
  BugReportsService,
  Album,
  AddTrackResult,
  AlbumService,
  Artist,
  ArtistsService,
  AuthPort,
  AiPlaylistColors,
  Genre,
  GenrePlaylistListItem,
  GenresService,
  NewRelease,
  ReleasesService,
  HttpOutcome,
  LibraryEntry,
  LibraryItem,
  LikedPlaylist,
  LikeOutcome,
  LibraryService,
  LikesService,
  LogPort,
  OnboardingArtist,
  OnboardingCompletion,
  OnboardingService,
  PageResult,
  Playlist,
  PlaylistDetail,
  PlaylistListItem,
  PlaylistsService,
  PlayerEvent,
  PlayerPort,
  PlaylistTrack,
  Profile,
  ProfileService,
  PublicGenrePlaylist,
  PublicService,
  RecentEntity,
  Recommendations,
  RecommendationsService,
  SearchResult,
  SearchService,
  StoragePort,
  StreamResolver,
  TrackCredits,
  TrackLyrics,
  TrackRelated,
  TracksService,
  UpNext,
} from "@beatly/core";
import type {
  AiAskInput,
  AiAskOutcome,
  AiChatMessage,
  AiConversation,
  AiConversationListItem,
  AiHistoryEntry,
  AiHistoryOutcome,
  AiHistoryService,
  AiProviderId,
  AiReply,
  DbPort,
  AiKeyStorePort,
  AiService,
  AiUnsavedPlaylists,
  HttpPort,
  SheetNudgeService,
  UnavailableTracks,
} from "@beatly/core";
import {
  AI_CONVERSATION_TITLE_MAX,
  createAiCoverSeenService,
  createAiFeedbackDayService,
  createAiMenuIntroService,
  createAiKeyService,
  createAiUnsavedPlaylists,
  createPlaybackController,
  createAutoplayService,
  createOnboardingMarkService,
  createRecentSearchesService,
  createSheetNudgeService,
  createUnavailableTracks,
} from "@beatly/core";
import { jest } from "@jest/globals";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import type { Core } from "../../src/createCore.ts";
import { CoreProvider } from "../../src/providers/CoreProvider.tsx";
import { createTestQueryClient } from "./queryClient.ts";

// The tiers of one picture, as the API sends them: three ready test URLs named by tier.
export const tiers = (name: string, color?: string | null) => ({
  small: `test://img/${name}/s`,
  medium: `test://img/${name}/m`,
  large: `test://img/${name}/l`,
  ...(color === undefined ? {} : { color }),
});

export const profileFixture: Profile = {
  id: "00000000-0000-0000-0000-000000000001",
  role: "user",
  username: "maxi_23",
  display_name: "Maxi",
  avatar_url: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  onboarding_completed_at: "2026-01-01T00:00:00Z",
};

// The curated artists of the onboarding: UCo1 to UCo6, in the order the API returns them.
export const onboardingArtistsFixture: OnboardingArtist[] = [1, 2, 3, 4, 5, 6].map((n) => ({
  id: `UCo${String(n)}`,
  name: `Onboarding Artist ${String(n)}`,
  thumbnail_url: `test://img/o${String(n)}`,
  image: tiers(`o${String(n)}`),
}));

export const completionFixture: OnboardingCompletion = {
  onboarding_completed_at: "2026-10-30T12:00:00+00:00",
  saved: 5,
  skipped: [],
};

export const newReleaseFixture: NewRelease = {
  album_id: "MPREr1",
  title: "Fresh Single",
  type: "single",
  artists: [
    { id: "UCa", name: "Artista A" },
    { id: "UCb", name: "Artista B" },
  ],
  thumbnail_url: "test://img/release",
  image: {
    small: "test://img/release/s",
    medium: "test://img/release/m",
    large: "test://img/release/l",
  },
};

export const noRecommendationsFixture: Recommendations = {
  albums_for_you: [],
  seed_sections: [],
  recommended_albums: [],
  recommended_artists: [],
  generated_at: null,
  valid_until: null,
};

const recSeed = (type: "artist" | "album", id: string, name: string) => ({
  type,
  id,
  name,
  thumbnail_url: `test://img/${id}`,
  image: tiers(id),
});
const recAlbum = (id: string, title: string, seed: ReturnType<typeof recSeed>) => ({
  id,
  title,
  artists: [{ id: `UC${id}`, name: `By ${title}` }],
  year: "2024",
  audio_playlist_id: null,
  thumbnail_url: `test://img/${id}`,
  image: tiers(id),
  reason: { type: "similar_to" as const, seed },
});
const recArtist = (id: string, name: string, seed: ReturnType<typeof recSeed>) => ({
  id,
  name,
  thumbnail_url: `test://img/${id}`,
  image: tiers(id),
  reason: { type: "similar_to" as const, seed },
});
const seedArtist = recSeed("artist", "UCseed", "Seed Artist");
const seedAlbum = recSeed("album", "MPREseed", "Seed Album");
const seedSection = (n: string, name: string): Recommendations["seed_sections"][number] => {
  const seed = recSeed("artist", `UCs${n}`, name);
  return {
    seed,
    items: [
      { type: "artist", ...recArtist(`UCi${n}`, `Item Artist ${name}`, seed) },
      { type: "album", ...recAlbum(`MPREi${n}`, `Item Album ${name}`, seed) },
    ],
  };
};

// A full set: both albums-for-you reasons, three seed sections of an artist and an album each, one recommended album and one recommended artist.
export const recommendationsFixture: Recommendations = {
  albums_for_you: [
    recAlbum("MPREfy1", "For You Artist-Seeded", seedArtist),
    recAlbum("MPREfy2", "For You Album-Seeded", seedAlbum),
  ],
  seed_sections: [
    seedSection("1", "Seed One"),
    seedSection("2", "Seed Two"),
    seedSection("3", "Seed Three"),
  ],
  recommended_albums: [recAlbum("MPREra1", "Rec Album", seedArtist)],
  recommended_artists: [recArtist("UCra1", "Rec Artist", seedArtist)],
  generated_at: "2026-10-30T12:00:00+00:00",
  valid_until: "2026-11-06T12:00:00+00:00",
};

export const recentFixture: RecentEntity = {
  entity_type: "album",
  entity_id: "a1",
  played_at: "2026-01-01T00:00:00Z",
  metadata: {
    title: "Recent album",
    subtitle: "Some artist",
    thumbnail_url: "test://img/r1",
    image: tiers("r1"),
  },
};

export const bugReportFixture: BugReport = {
  id: "r1",
  reporter_id: "u1",
  category: "playback",
  description: "The song stops after a minute",
  entity_type: null,
  entity_id: null,
  status: "open",
  created_at: "2026-10-01T10:00:00.123456+00:00",
  updated_at: "2026-10-01T10:00:00.123456+00:00",
};

export const trackBugReportFixture: BugReport = {
  ...bugReportFixture,
  id: "r2",
  category: "ui",
  description: "The cover is cut",
  entity_type: "track",
  entity_id: "t1",
  status: "closed",
};

export const triageReportFixture: BugReportWithReporter = {
  ...bugReportFixture,
  reporter: { id: "u1", display_name: "Maxi", username: "maxi_23" },
};

export const triageUsernameFixture: BugReportWithReporter = {
  ...trackBugReportFixture,
  id: "r3",
  status: "closed",
  reporter: { id: "u3", display_name: null, username: "lu" },
};

export const triageAnonymousFixture: BugReportWithReporter = {
  ...bugReportFixture,
  id: "r4",
  category: "crash",
  description: "It closes by itself",
  reporter: { id: "u4", display_name: null, username: null },
};

export const playlistFixture: PlaylistListItem = {
  id: "p1",
  owner_id: "00000000-0000-0000-0000-000000000001",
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

export const playlistDetailFixture: PlaylistDetail = {
  id: "p1",
  owner_id: "00000000-0000-0000-0000-000000000001",
  title: "Road trip",
  description: "Windows down",
  is_public: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
  total_count: 2,
  total_duration_seconds: 4440,
  thumbnail_urls: ["test://img/1", "test://img/2", "test://img/3", "test://img/4"],
  mosaic: [tiers("1"), tiers("2"), tiers("3"), tiers("4")],
  source: "user",
  cover: null,
};

// The liked route sends no thumbnail_urls.
export const likedDetailFixture: LikedPlaylist = {
  owner_id: playlistDetailFixture.owner_id,
  created_at: playlistDetailFixture.created_at,
  updated_at: playlistDetailFixture.updated_at,
  is_public: playlistDetailFixture.is_public,
  id: "liked",
  title: "liked",
  description: null,
  total_count: 0,
  total_duration_seconds: 0,
  source: "user",
  cover: null,
};

export const publicGenrePlaylistFixture: PublicGenrePlaylist = {
  id: "gp1",
  title: "Pop hits",
  description: null,
  track_count: 12,
  total_duration_seconds: 2400,
  thumbnails: ["test://img/1", "test://img/2", "test://img/3", "test://img/4"],
  mosaic: [tiers("1"), tiers("2"), tiers("3"), tiers("4")],
  thumbnail_url: "test://img/cover",
  image: tiers("cover"),
  tracks: [],
};

export const playlistTrackFixture: PlaylistTrack = {
  track_id: "t1",
  title: "First Song",
  artists: [{ id: "ar1", name: "Test Artist" }],
  album: "Test Album",
  album_id: "al1",
  duration_seconds: 248,
  thumbnail_url: "test://img/t1",
  image: tiers("t1"),
  position: 1,
};

export const likedEntryFixture: LibraryEntry = {
  kind: "playlist",
  id: "liked",
  title: "liked",
  thumbnail_url: null,
  image: null,
  subtitle: null,
  source: "liked",
  thumbnail_urls: [],
  mosaic: [],
  cover: null,
};

export const ownPlaylistEntryFixture: LibraryEntry = {
  kind: "playlist",
  id: "p1",
  title: "Road trip",
  thumbnail_url: null,
  image: null,
  subtitle: null,
  source: "user",
  thumbnail_urls: ["test://img/1", "test://img/2", "test://img/3", "test://img/4"],
  mosaic: [tiers("1"), tiers("2"), tiers("3"), tiers("4")],
  cover: null,
};

export const savedAlbumEntryFixture: LibraryEntry = {
  kind: "album",
  id: "a1",
  title: "Saved album",
  thumbnail_url: "test://img/a1",
  image: tiers("a1"),
  subtitle: "Some artist",
  source: "external",
  thumbnail_urls: [],
  mosaic: [],
  cover: null,
};

export const artistEntryFixture: LibraryEntry = {
  kind: "artist",
  id: "ar1",
  title: "Test Artist",
  thumbnail_url: "test://img/ar1",
  image: tiers("ar1"),
  subtitle: null,
  source: "external",
  thumbnail_urls: [],
  mosaic: [],
  cover: null,
};

export const savedPlaylistEntryFixture: LibraryEntry = {
  kind: "playlist",
  id: "gp1",
  title: "Saved playlist",
  thumbnail_url: null,
  image: null,
  subtitle: null,
  source: "genre",
  thumbnail_urls: [],
  mosaic: [],
  cover: null,
};

export const libraryItemFixture: LibraryItem = {
  kind: "album",
  external_id: "MPREb_1",
  title: "Test Album",
  thumbnail_url: "test://img/al1",
  image: tiers("al1"),
  artist: "Test Artist",
  artist_id: "ar1",
  album_id: "MPREb_1",
  album_name: "Test Album",
  source: "external",
  added_at: "2026-02-01T00:00:00Z",
  updated_at: "2026-02-01T00:00:00Z",
};

export const createdPlaylistFixture: Playlist = {
  id: "p9",
  owner_id: "00000000-0000-0000-0000-000000000001",
  title: "New one",
  description: null,
  is_public: false,
  created_at: "2026-02-01T00:00:00Z",
  updated_at: "2026-02-01T00:00:00Z",
  source: "user",
  cover: null,
};

export const genreFixture: Genre = { slug: "pop", name: "Pop", description: null };

export const genrePlaylistFixture: GenrePlaylistListItem = {
  id: "gp1",
  title: "Pop hits",
  description: null,
  thumbnail_url: "test://img/cover",
  image: tiers("cover"),
  track_count: 12,
  category: "Hits",
  thumbnail_urls: ["test://img/1", "test://img/2", "test://img/3", "test://img/4"],
  mosaic: [tiers("1"), tiers("2"), tiers("3"), tiers("4")],
};

export const searchResultFixture: SearchResult = {
  artist: { id: "ar1", name: "Test Artist", thumbnail_url: "test://img/ar1", image: tiers("ar1") },
  songs: [
    {
      track_id: "t1",
      title: "Test Song",
      artists: [{ id: "ar1", name: "Test Artist" }],
      album: "Test Album",
      album_id: "al1",
      duration_seconds: 225,
      thumbnail_url: "test://img/t1",
      image: tiers("t1"),
    },
  ],
  albums: [
    {
      id: "al1",
      title: "Test Album",
      artists: [{ id: "ar1", name: "Test Artist" }],
      year: "2024",
      thumbnail_url: null,
      image: null,
    },
  ],
};

export const artistFixture: Artist = {
  id: "UCar1",
  name: "Test Artist",
  thumbnail_url: "test://img/ar1",
  image: tiers("ar1"),
  songs: [
    {
      track_id: "t1",
      title: "Popular Song",
      artists: [{ id: "UCar1", name: "Test Artist" }],
      album: "Test Album",
      album_id: "MPREb_1",
      duration_seconds: 248,
      thumbnail_url: "test://img/t1",
      image: tiers("t1"),
    },
    {
      track_id: null,
      title: "Hidden Song",
      artists: [{ id: "ar9", name: "Hidden Artist" }],
      album: null,
      album_id: null,
      duration_seconds: null,
      thumbnail_url: null,
      image: null,
    },
  ],
  albums: [
    {
      id: "MPREb_1",
      title: "First Album",
      artists: [{ id: "UCar1", name: "Test Artist" }],
      year: "2013",
      audio_playlist_id: null,
      thumbnail_url: null,
      image: null,
    },
  ],
  singles: [
    {
      id: "MPREb_4",
      title: "A Single",
      year: "2024",
      type: "Single",
      thumbnail_url: null,
      image: null,
    },
    { id: "MPREb_5", title: "An EP", year: "2023", type: "EP", thumbnail_url: null, image: null },
  ],
  related: [{ id: "UCar2", name: "Similar Artist", thumbnail_url: null, image: null }],
};

export const albumFixture: Album = {
  id: "MPREb_1",
  title: "Test Album",
  year: "2013",
  artists: [{ id: "ar1", name: "Test Artist" }],
  track_count: 13,
  duration_seconds: 4440,
  audio_playlist_id: "OLAK5uy_1",
  thumbnail_url: "test://img/al1",
  image: tiers("al1"),
  tracks: [
    {
      track_id: "t1",
      title: "First Song",
      artists: [{ id: "ar1", name: "Test Artist" }],
      duration_seconds: 248,
      is_available: true,
      track_number: 1,
    },
    {
      track_id: null,
      title: "Hidden Song",
      artists: [{ id: "ar9", name: "Hidden Artist" }],
      duration_seconds: null,
      is_available: false,
      track_number: 2,
    },
  ],
  other_versions: [
    {
      id: "MPREb_2",
      title: "Other Version",
      artists: [{ id: "ar1", name: "Test Artist" }],
      year: "2014",
      audio_playlist_id: "OLAK5uy_2",
      thumbnail_url: "test://img/al2",
      image: tiers("al2"),
    },
  ],
  related_recommendations: [
    {
      id: "MPREb_3",
      title: "Recommended Album",
      artists: [{ id: "ar2", name: "Another Artist" }],
      year: null,
      audio_playlist_id: null,
      thumbnail_url: null,
      image: null,
    },
  ],
};

const trackRef = (id: string) => ({
  track_id: id,
  title: `Up ${id}`,
  artists: [{ id: "ar1", name: "Test Artist" }],
  album: "Test Album",
  album_id: "al1",
  duration_seconds: 200,
  thumbnail_url: `test://img/${id}`,
  image: tiers(id),
});

// The first track is the requested one, as the route sends it.
export const upNextFixture: UpNext = {
  tracks: [trackRef("t1"), trackRef("u2"), trackRef("u3")],
};

export const lyricsFixture: TrackLyrics = {
  lyrics: {
    has_timestamps: true,
    source: "test",
    lines: [
      { text: "Line one", start_ms: 0, end_ms: 10000 },
      { text: "Line two", start_ms: 10000, end_ms: 20000 },
      { text: "Line three", start_ms: 20000, end_ms: 30000 },
    ],
  },
};

export const relatedFixture: TrackRelated = {
  songs: [trackRef("r1")],
  artists: [{ id: "UCar2", name: "Similar Artist", thumbnail_url: null, image: null }],
  albums: [
    {
      id: "MPREb_2",
      title: "Related Album",
      artists: [{ id: "ar2", name: "Another Artist" }],
      year: "2014",
      audio_playlist_id: null,
      thumbnail_url: null,
      image: null,
    },
  ],
};

export const creditsFixture: TrackCredits = {
  performed_by: { localized_title: "Performed by", names: ["Test Artist"] },
  written_by: { localized_title: "Written by", names: ["Writer One", "Writer Two"] },
  produced_by: null,
  music_metadata_provided_by: null,
  other_sections: [{ localized_title: "Mixed by", names: ["Mixer"] }],
};

export const emptyCreditsFixture: TrackCredits = {
  performed_by: null,
  written_by: null,
  produced_by: null,
  music_metadata_provided_by: null,
  other_sections: [],
};

// A sheet nudge service that never nudges, for tests whose animation spies must not see the handle's bounce.
export const noSheetNudge: SheetNudgeService = { take: () => false };

export function memoryStorage(initial: Record<string, string> = {}): StoragePort {
  const values = new Map<string, string>(Object.entries(initial));
  return {
    get: (key) => Promise.resolve(values.get(key) ?? null),
    set: (key, value) => {
      values.set(key, value);
      return Promise.resolve();
    },
    delete: (key) => {
      values.delete(key);
      return Promise.resolve();
    },
  };
}

export function pageOf<T>(
  items: T[],
  page: Partial<PageResult<T>["page"]> = {},
): HttpOutcome<PageResult<T>> {
  return {
    kind: "success",
    maxAgeSeconds: 0,
    data: {
      items,
      page: { limit: 50, next_cursor: null, has_more: false, total: items.length, ...page },
      restartedFromFirstPage: false,
    },
  };
}

export function successOf(data: Profile): HttpOutcome<Profile> {
  return { kind: "success", data, maxAgeSeconds: 0 };
}

function baseAuth() {
  return {
    getAccessToken: jest.fn<AuthPort["getAccessToken"]>(() => Promise.resolve("test-token")),
    getStatus: jest.fn<AuthPort["getStatus"]>(() => Promise.resolve("signed_in")),
    getEmail: jest.fn<AuthPort["getEmail"]>(() => Promise.resolve("listener@example.com")),
    getUserId: jest.fn<AuthPort["getUserId"]>(() => Promise.resolve("user-1")),
    onAuthChange: jest.fn<AuthPort["onAuthChange"]>(() => () => undefined),
    signIn: jest.fn<AuthPort["signIn"]>(() => Promise.resolve({ kind: "success" })),
    signUp: jest.fn<AuthPort["signUp"]>(() => Promise.resolve({ kind: "confirmation_sent" })),
    signOut: jest.fn<AuthPort["signOut"]>(() => Promise.resolve({ kind: "success" })),
    confirmEmail: jest.fn<AuthPort["confirmEmail"]>(() => Promise.resolve({ kind: "success" })),
  };
}

export type MockAuth = ReturnType<typeof baseAuth>;

export function makeAuth(overrides: Partial<MockAuth> = {}): MockAuth {
  return { ...baseAuth(), ...overrides };
}

// An in-memory AI key store for the screen and hook tests; read() shows what is stored and key() the key inside it.
export function memoryAiKeyStore(initial: string | null = null) {
  let value = initial;
  const port: AiKeyStorePort = {
    read: () => Promise.resolve(value),
    write: (key) => {
      value = key;
      return Promise.resolve();
    },
    remove: () => {
      value = null;
      return Promise.resolve();
    },
  };
  return {
    port,
    read: () => value,
    // The key inside the stored record (the store holds the AI and the key as one JSON value); a raw key is its own key.
    key: (): string | null => {
      if (value === null) return null;
      try {
        const parsed: unknown = JSON.parse(value);
        if (typeof parsed === "object" && parsed !== null && "key" in parsed) {
          return typeof parsed.key === "string" ? parsed.key : null;
        }
      } catch {
        return value;
      }
      return value;
    },
  };
}

export function makeLog() {
  return {
    debug: jest.fn<LogPort["debug"]>(),
    info: jest.fn<LogPort["info"]>(),
    warn: jest.fn<LogPort["warn"]>(),
    error: jest.fn<LogPort["error"]>(),
  };
}

// Reads a flag of a node's accessibilityState without an untyped member access.
export function stateFlag(
  node: { props: unknown },
  flag: "disabled" | "busy" | "checked" | "selected",
) {
  const props = node.props;
  if (typeof props !== "object" || props === null || !("accessibilityState" in props))
    return undefined;
  const state = props.accessibilityState;
  if (typeof state !== "object" || state === null || !(flag in state)) return undefined;
  return (state as Record<string, unknown>)[flag];
}

// An inline player port: jest.fn members and an emit that sends an event to the registered listener.
export function makePlayer() {
  let listener: (event: PlayerEvent) => void = () => undefined;
  const port = {
    load: jest.fn<PlayerPort["load"]>(),
    play: jest.fn<PlayerPort["play"]>(),
    pause: jest.fn<PlayerPort["pause"]>(),
    seek: jest.fn<PlayerPort["seek"]>(() => Promise.resolve()),
    unload: jest.fn<PlayerPort["unload"]>(),
    setNowPlaying: jest.fn<PlayerPort["setNowPlaying"]>(),
    onEvent: jest.fn<PlayerPort["onEvent"]>((next) => {
      listener = next;
      return () => undefined;
    }),
  };
  return {
    port,
    emit: (event: PlayerEvent) => {
      listener(event);
    },
  };
}

// A database with no SQL engine (the mobile tests have none): writes resolve, reads return no rows, so the real unsaved store runs in memory.
const nullDb: DbPort = {
  run: () => Promise.resolve(),
  all: () => Promise.resolve([]),
  transaction: async (work) => {
    await work(nullDb);
  },
};

export function makeUnsavedStore(): AiUnsavedPlaylists {
  return createAiUnsavedPlaylists({
    db: nullDb,
    log: {
      debug: () => undefined,
      info: () => undefined,
      warn: () => undefined,
      error: () => undefined,
    },
    migrated: Promise.resolve({ kind: "success" }),
  });
}

interface StoredEntry {
  readonly entry: AiHistoryEntry;
  readonly forSeq: number | null;
}
interface StoredConversation {
  readonly id: number;
  readonly createdAt: number;
  updatedAt: number;
  title: string | null;
  pinnedAt: number | null;
  provider: AiProviderId | null;
  model: string | null;
  rows: StoredEntry[];
}

const success = <T,>(data: T): AiHistoryOutcome<T> => ({ kind: "success", data });

// The AI history service over memory: the same rules as core's, with no SQL. Every method is a jest.fn; an override replaces its method.
export function makeAiHistory(
  unsaved: AiUnsavedPlaylists,
  overrides: Partial<AiHistoryService> = {},
) {
  const conversations: StoredConversation[] = [];
  let nextId = 1;
  const historyOf = (rows: readonly StoredEntry[]): AiChatMessage[] => {
    const history: AiChatMessage[] = [];
    for (const { entry, forSeq } of rows) {
      if (entry.role !== "ai") continue;
      let reply: AiReply | null = null;
      if (entry.kind === "answer" || entry.kind === "playlist") reply = entry.reply;
      else if (entry.kind === "refusal") reply = { type: "refusal" };
      const asked = rows.find((row) => row.entry.role === "user" && row.entry.id === forSeq);
      if (reply === null || asked?.entry.role !== "user") continue;
      history.push({ role: "user", text: asked.entry.text }, { role: "assistant", reply });
    }
    return history;
  };
  const conversationOf = (stored: StoredConversation): AiConversation => ({
    id: stored.id,
    createdAt: stored.createdAt,
    provider: stored.provider,
    model: stored.model,
    entries: stored.rows.map((row) => row.entry),
    history: historyOf(stored.rows),
  });
  // Ticks forward so two writes in the same millisecond still order.
  let clock = 0;
  const tick = (): number => {
    clock = Math.max(Date.now(), clock + 1);
    return clock;
  };
  const last = jest.fn<AiHistoryService["last"]>(() => {
    const newest = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt || b.id - a.id)[0];
    return Promise.resolve(success(newest === undefined ? null : conversationOf(newest)));
  });
  const open = jest.fn<AiHistoryService["open"]>((id) => {
    const found = conversations.find((c) => c.id === id);
    return Promise.resolve(success(found === undefined ? null : conversationOf(found)));
  });
  const list = jest.fn<AiHistoryService["list"]>(() => {
    const items: AiConversationListItem[] = [];
    const ordered = conversations
      .filter((c) => c.rows.length > 0)
      .sort(
        (a, b) =>
          Number(a.pinnedAt === null) - Number(b.pinnedAt === null) ||
          (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0) ||
          b.updatedAt - a.updatedAt ||
          b.id - a.id,
      );
    for (const c of ordered) {
      const first = c.rows.find((row) => row.entry.role === "user")?.entry;
      const text = first?.role === "user" ? first.text.trim() : null;
      const title = c.title ?? text;
      if (title === null) return Promise.resolve({ kind: "storage_failure", cause: "schema" });
      items.push({
        id: c.id,
        title,
        kind: c.rows.some((row) => row.entry.role === "ai" && row.entry.kind === "playlist")
          ? "playlist"
          : "question",
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        pinned: c.pinnedAt !== null,
      });
    }
    return Promise.resolve(success(items));
  });
  const rename = jest.fn<AiHistoryService["rename"]>((id, title) => {
    const trimmed = title.trim();
    if (trimmed.length > AI_CONVERSATION_TITLE_MAX) return Promise.resolve({ kind: "invalid" });
    const conversation = conversations.find((c) => c.id === id);
    if (conversation !== undefined) conversation.title = trimmed === "" ? null : trimmed;
    return Promise.resolve(success(null));
  });
  const pin = jest.fn<AiHistoryService["pin"]>((ids) => {
    for (const c of conversations) {
      if (ids.includes(c.id) && c.pinnedAt === null) c.pinnedAt = tick();
    }
    return Promise.resolve(success(null));
  });
  const unpin = jest.fn<AiHistoryService["unpin"]>((ids) => {
    for (const c of conversations) {
      if (ids.includes(c.id)) c.pinnedAt = null;
    }
    return Promise.resolve(success(null));
  });
  const remove = jest.fn<AiHistoryService["remove"]>((ids) => {
    const gone = conversations.filter((c) => ids.includes(c.id));
    const kept = conversations.filter((c) => !ids.includes(c.id));
    const playlistIdsOf = (list: readonly StoredConversation[]): Set<string> =>
      new Set(
        list.flatMap((c) =>
          c.rows.flatMap(({ entry }) =>
            entry.role === "ai" && entry.kind === "playlist" ? [entry.playlistId] : [],
          ),
        ),
      );
    const keptIds = playlistIdsOf(kept);
    unsaved.forgetIds([...playlistIdsOf(gone)].filter((id) => !keptIds.has(id)));
    conversations.splice(0, conversations.length, ...kept);
    return Promise.resolve(success(null));
  });
  const start = jest.fn<AiHistoryService["start"]>(() => {
    const createdAt = Date.now();
    const conversation: StoredConversation = {
      id: nextId++,
      createdAt,
      updatedAt: createdAt,
      title: null,
      pinnedAt: null,
      provider: null,
      model: null,
      rows: [],
    };
    conversations.push(conversation);
    return Promise.resolve(success({ id: conversation.id, createdAt: conversation.createdAt }));
  });
  const append = jest.fn<AiHistoryService["append"]>((conversationId, entry, forSeq, by) => {
    const conversation = conversations.find((c) => c.id === conversationId);
    conversation?.rows.push({ entry, forSeq });
    if (conversation !== undefined) conversation.updatedAt = tick();
    if (conversation !== undefined && by !== null) {
      conversation.provider = by.provider;
      conversation.model = by.model;
    }
    return Promise.resolve(success(null));
  });
  const reserve = jest.fn<AiHistoryService["reserve"]>((conversationId, question, answer) => {
    const conversation = conversations.find((c) => c.id === conversationId);
    if (conversation === undefined) return Promise.resolve(success(null));
    conversation.updatedAt = tick();
    if (question !== null) conversation.rows.push({ entry: question, forSeq: null });
    conversation.rows.push({
      entry: { id: answer.seq, role: "ai", kind: "unanswered", forId: answer.forSeq },
      forSeq: answer.forSeq,
    });
    return Promise.resolve(success(null));
  });
  const fill = jest.fn<AiHistoryService["fill"]>((conversationId, entry, forSeq, by) => {
    const conversation = conversations.find((c) => c.id === conversationId);
    const place = conversation?.rows.find(
      (row) =>
        row.entry.id === entry.id &&
        row.forSeq === forSeq &&
        row.entry.role === "ai" &&
        row.entry.kind === "unanswered",
    );
    if (conversation === undefined || place === undefined) return Promise.resolve(success(false));
    conversation.rows = conversation.rows.map((row) => (row === place ? { ...row, entry } : row));
    if (by !== null) {
      conversation.provider = by.provider;
      conversation.model = by.model;
    }
    return Promise.resolve(success(true));
  });
  const setVote = jest.fn<AiHistoryService["setVote"]>((conversationId, seq, vote) => {
    const conversation = conversations.find((c) => c.id === conversationId);
    if (conversation !== undefined) {
      conversation.rows = conversation.rows.map((row) =>
        row.entry.id === seq &&
        row.entry.role === "ai" &&
        row.entry.kind === "playlist" &&
        row.entry.vote === null
          ? { ...row, entry: { ...row.entry, vote } }
          : row,
      );
    }
    return Promise.resolve(success(null));
  });
  const removeAnswers = jest.fn<AiHistoryService["removeAnswers"]>((conversationId, forSeq) => {
    const conversation = conversations.find((c) => c.id === conversationId);
    if (conversation !== undefined) {
      conversation.rows = conversation.rows.filter(
        ({ entry, forSeq: at }) =>
          !(
            entry.role === "ai" &&
            entry.kind !== "answer" &&
            entry.kind !== "playlist" &&
            at === forSeq
          ),
      );
    }
    return Promise.resolve(success(null));
  });
  const setResolution = jest.fn<AiHistoryService["setResolution"]>(
    (conversationId, seq, resolution) => {
      const conversation = conversations.find((c) => c.id === conversationId);
      if (conversation !== undefined) {
        conversation.rows = conversation.rows.map((row) =>
          row.entry.id === seq && row.entry.role === "ai" && row.entry.kind === "playlist"
            ? { ...row, entry: { ...row.entry, resolution } }
            : row,
        );
      }
      return Promise.resolve(success(null));
    },
  );
  const usage = jest.fn<AiHistoryService["usage"]>(() =>
    Promise.resolve(
      success({ conversations: conversations.filter((c) => c.rows.length > 0).length, bytes: 0 }),
    ),
  );
  const clear = jest.fn<AiHistoryService["clear"]>(() => {
    unsaved.forget();
    conversations.length = 0;
    return Promise.resolve(success(null));
  });
  const service: { [K in keyof AiHistoryService]: jest.Mock<AiHistoryService[K]> } = {
    last: overrides.last ? jest.fn(overrides.last) : last,
    list: overrides.list ? jest.fn(overrides.list) : list,
    open: overrides.open ? jest.fn(overrides.open) : open,
    rename: overrides.rename ? jest.fn(overrides.rename) : rename,
    pin: overrides.pin ? jest.fn(overrides.pin) : pin,
    unpin: overrides.unpin ? jest.fn(overrides.unpin) : unpin,
    remove: overrides.remove ? jest.fn(overrides.remove) : remove,
    start: overrides.start ? jest.fn(overrides.start) : start,
    append: overrides.append ? jest.fn(overrides.append) : append,
    reserve: overrides.reserve ? jest.fn(overrides.reserve) : reserve,
    fill: overrides.fill ? jest.fn(overrides.fill) : fill,
    setVote: overrides.setVote ? jest.fn(overrides.setVote) : setVote,
    removeAnswers: overrides.removeAnswers ? jest.fn(overrides.removeAnswers) : removeAnswers,
    setResolution: overrides.setResolution ? jest.fn(overrides.setResolution) : setResolution,
    usage: overrides.usage ? jest.fn(overrides.usage) : usage,
    clear: overrides.clear ? jest.fn(overrides.clear) : clear,
  };
  return { service, conversations };
}

export function makeCore(
  options: {
    auth?: MockAuth;
    getMyProfile?: ProfileService["getMyProfile"];
    updateMyProfile?: ProfileService["updateMyProfile"];
    listRecents?: ActivityService["listRecents"];
    logPlay?: ActivityService["logPlay"];
    registerRecent?: ActivityService["registerRecent"];
    createBugReport?: BugReportsService["createBugReport"];
    listMyBugReports?: BugReportsService["listMyBugReports"];
    listBugReports?: BugReportsService["listBugReports"];
    updateBugReportStatus?: BugReportsService["updateBugReportStatus"];
    listPlaylists?: PlaylistsService["listPlaylists"];
    createPlaylist?: PlaylistsService["createPlaylist"];
    // What saving an AI playlist answers; fails with a network cause by default.
    createAiPlaylist?: PlaylistsService["createAiPlaylist"];
    // What resolving an AI reply's tracks answers; fails with a network cause by default.
    resolveTracks?: AiService["resolveTracks"];
    // What sending feedback answers; succeeds with null by default.
    sendFeedback?: AiService["sendFeedback"];
    listLibrary?: LibraryService["listLibrary"];
    getSavedState?: LibraryService["getSavedState"];
    saveItem?: LibraryService["saveItem"];
    removeItem?: LibraryService["removeItem"];
    sync?: LikesService["sync"];
    clear?: LikesService["clear"];
    listGenres?: GenresService["listGenres"];
    listReleases?: ReleasesService["listReleases"];
    listGenrePlaylists?: GenresService["listGenrePlaylists"];
    listGenreCategories?: GenresService["listGenreCategories"];
    search?: SearchService["search"];
    getAlbum?: AlbumService["getAlbum"];
    getArtist?: ArtistsService["getArtist"];
    getPlaylist?: PlaylistsService["getPlaylist"];
    listPlaylistTracks?: PlaylistsService["listPlaylistTracks"];
    getLikedPlaylist?: PlaylistsService["getLikedPlaylist"];
    listLikedTracks?: PlaylistsService["listLikedTracks"];
    getGenrePlaylist?: PublicService["getGenrePlaylist"];
    getUpNext?: TracksService["getUpNext"];
    getLyrics?: TracksService["getLyrics"];
    getRelated?: TracksService["getRelated"];
    getCredits?: TracksService["getCredits"];
    listPlaylistsWithTrack?: PlaylistsService["listPlaylistsWithTrack"];
    addTrackToPlaylist?: PlaylistsService["addTrackToPlaylist"];
    createPlaylistWithTrack?: PlaylistsService["createPlaylistWithTrack"];
    removeTrackFromPlaylist?: PlaylistsService["removeTrackFromPlaylist"];
    moveTrack?: PlaylistsService["moveTrack"];
    updatePlaylist?: PlaylistsService["updatePlaylist"];
    deletePlaylist?: PlaylistsService["deletePlaylist"];
    // What setLiked answers after it flipped the mirror, as the real service does before the network.
    likeOutcome?: () => Promise<LikeOutcome>;
    likedIds?: readonly string[];
    listOnboardingArtists?: OnboardingService["listArtists"];
    similarArtists?: OnboardingService["similar"];
    completeOnboarding?: OnboardingService["complete"];
    finishOnboarding?: OnboardingService["finish"];
    generateRecommendations?: RecommendationsService["generate"];
    storage?: StoragePort;
    // The unavailable tracks store; the real one over the in-memory storage by default.
    unavailableTracks?: UnavailableTracks;
    aiKeyStore?: AiKeyStorePort;
    aiKeyHttp?: HttpPort;
    // What the AI chat answers; fails with a network cause by default.
    aiAsk?: (input: AiAskInput) => Promise<AiAskOutcome>;
    sheetNudge?: SheetNudgeService;
    aiUnsavedPlaylists?: AiUnsavedPlaylists;
    // Overrides of the in-memory AI history, e.g. a read that fails.
    aiHistory?: Partial<AiHistoryService>;
    resolve?: StreamResolver["resolve"];
  } = {},
) {
  const auth = options.auth ?? makeAuth();
  const getMyProfile = jest.fn<ProfileService["getMyProfile"]>(
    options.getMyProfile ?? (() => Promise.resolve(successOf(profileFixture))),
  );
  const updateMyProfile = jest.fn<ProfileService["updateMyProfile"]>(
    options.updateMyProfile ?? (() => Promise.resolve(successOf(profileFixture))),
  );
  const listOnboardingArtists = jest.fn<OnboardingService["listArtists"]>(
    options.listOnboardingArtists ??
      (() => Promise.resolve(pageOf<OnboardingArtist>(onboardingArtistsFixture))),
  );
  const similarArtists = jest.fn<OnboardingService["similar"]>(
    options.similarArtists ??
      (() => Promise.resolve({ kind: "success", data: { artists: [] }, maxAgeSeconds: 0 })),
  );
  const completeOnboarding = jest.fn<OnboardingService["complete"]>(
    options.completeOnboarding ??
      (() => Promise.resolve({ kind: "success", data: completionFixture, maxAgeSeconds: 0 })),
  );
  const finishOnboarding = jest.fn<OnboardingService["finish"]>(
    options.finishOnboarding ??
      (() => Promise.resolve({ kind: "success", data: completionFixture, maxAgeSeconds: 0 })),
  );
  const generateRecommendations = jest.fn<RecommendationsService["generate"]>(
    options.generateRecommendations ??
      (() =>
        Promise.resolve({ kind: "success", data: noRecommendationsFixture, maxAgeSeconds: 0 })),
  );
  const listRecents = jest.fn<ActivityService["listRecents"]>(
    options.listRecents ?? (() => Promise.resolve(pageOf<RecentEntity>([]))),
  );
  const logPlay = jest.fn<ActivityService["logPlay"]>(
    options.logPlay ??
      (() =>
        Promise.resolve({
          kind: "success",
          data: { track_id: "t1", played_at: "2026-01-01T00:00:00Z" },
          maxAgeSeconds: 0,
        })),
  );
  const registerRecent = jest.fn<ActivityService["registerRecent"]>(
    options.registerRecent ??
      (() => Promise.resolve({ kind: "success", data: recentFixture, maxAgeSeconds: 0 })),
  );
  const createBugReport = jest.fn<BugReportsService["createBugReport"]>(
    options.createBugReport ??
      (() => Promise.resolve({ kind: "success", data: bugReportFixture, maxAgeSeconds: 0 })),
  );
  const listMyBugReports = jest.fn<BugReportsService["listMyBugReports"]>(
    options.listMyBugReports ?? (() => Promise.resolve(pageOf<BugReport>([]))),
  );
  const listBugReports = jest.fn<BugReportsService["listBugReports"]>(
    options.listBugReports ?? (() => Promise.resolve(pageOf<BugReportWithReporter>([]))),
  );
  const updateBugReportStatus = jest.fn<BugReportsService["updateBugReportStatus"]>(
    options.updateBugReportStatus ??
      (() => Promise.resolve({ kind: "success", data: bugReportFixture, maxAgeSeconds: 0 })),
  );
  const listPlaylists = jest.fn<PlaylistsService["listPlaylists"]>(
    options.listPlaylists ?? (() => Promise.resolve(pageOf<PlaylistListItem>([]))),
  );
  const createPlaylist = jest.fn<PlaylistsService["createPlaylist"]>(
    options.createPlaylist ??
      (() => Promise.resolve({ kind: "success", data: createdPlaylistFixture, maxAgeSeconds: 0 })),
  );
  const createAiPlaylist = jest.fn<PlaylistsService["createAiPlaylist"]>(
    options.createAiPlaylist ??
      (() => Promise.resolve({ kind: "transport_failure", cause: "network" })),
  );
  const resolveTracks = jest.fn<AiService["resolveTracks"]>(
    options.resolveTracks ??
      (() => Promise.resolve({ kind: "transport_failure", cause: "network" })),
  );
  const sendFeedback = jest.fn<AiService["sendFeedback"]>(
    options.sendFeedback ??
      (() => Promise.resolve({ kind: "success", data: null, maxAgeSeconds: 0 })),
  );
  const listLibrary = jest.fn<LibraryService["listLibrary"]>(
    options.listLibrary ?? (() => Promise.resolve(pageOf<LibraryEntry>([likedEntryFixture]))),
  );
  const getSavedState = jest.fn<LibraryService["getSavedState"]>(
    options.getSavedState ??
      (() => Promise.resolve({ kind: "success", data: { saved: false }, maxAgeSeconds: 0 })),
  );
  const saveItem = jest.fn<LibraryService["saveItem"]>(
    options.saveItem ??
      (() => Promise.resolve({ kind: "success", data: libraryItemFixture, maxAgeSeconds: 0 })),
  );
  const removeItem = jest.fn<LibraryService["removeItem"]>(
    options.removeItem ??
      (() => Promise.resolve({ kind: "success", data: null, maxAgeSeconds: 0 })),
  );
  const listReleases = jest.fn<ReleasesService["listReleases"]>(
    options.listReleases ?? (() => Promise.resolve(pageOf<NewRelease>([]))),
  );
  const listGenres = jest.fn<GenresService["listGenres"]>(
    options.listGenres ?? (() => Promise.resolve(pageOf<Genre>([]))),
  );
  const listGenrePlaylists = jest.fn<GenresService["listGenrePlaylists"]>(
    options.listGenrePlaylists ?? (() => Promise.resolve(pageOf<GenrePlaylistListItem>([]))),
  );
  const listGenreCategories = jest.fn<GenresService["listGenreCategories"]>(
    options.listGenreCategories ?? (() => Promise.resolve(pageOf<string>([]))),
  );
  const search = jest.fn<SearchService["search"]>(
    options.search ??
      (() => Promise.resolve({ kind: "success", data: searchResultFixture, maxAgeSeconds: 0 })),
  );
  const getAlbum = jest.fn<AlbumService["getAlbum"]>(
    options.getAlbum ??
      (() => Promise.resolve({ kind: "success", data: albumFixture, maxAgeSeconds: 0 })),
  );
  const getArtist = jest.fn<ArtistsService["getArtist"]>(
    options.getArtist ??
      (() => Promise.resolve({ kind: "success", data: artistFixture, maxAgeSeconds: 0 })),
  );
  const getPlaylist = jest.fn<PlaylistsService["getPlaylist"]>(
    options.getPlaylist ??
      (() => Promise.resolve({ kind: "success", data: playlistDetailFixture, maxAgeSeconds: 0 })),
  );
  const listPlaylistTracks = jest.fn<PlaylistsService["listPlaylistTracks"]>(
    options.listPlaylistTracks ?? (() => Promise.resolve(pageOf<PlaylistTrack>([]))),
  );
  const getLikedPlaylist = jest.fn<PlaylistsService["getLikedPlaylist"]>(
    options.getLikedPlaylist ??
      (() => Promise.resolve({ kind: "success", data: likedDetailFixture, maxAgeSeconds: 0 })),
  );
  const listLikedTracks = jest.fn<PlaylistsService["listLikedTracks"]>(
    options.listLikedTracks ?? (() => Promise.resolve(pageOf<PlaylistTrack>([]))),
  );
  const getGenrePlaylist = jest.fn<PublicService["getGenrePlaylist"]>(
    options.getGenrePlaylist ??
      (() =>
        Promise.resolve({
          kind: "success",
          data: publicGenrePlaylistFixture,
          maxAgeSeconds: 0,
        })),
  );
  const getUpNext = jest.fn<TracksService["getUpNext"]>(
    options.getUpNext ??
      (() => Promise.resolve({ kind: "success", data: upNextFixture, maxAgeSeconds: 0 })),
  );
  const getLyrics = jest.fn<TracksService["getLyrics"]>(
    options.getLyrics ??
      (() => Promise.resolve({ kind: "success", data: lyricsFixture, maxAgeSeconds: 0 })),
  );
  const getRelated = jest.fn<TracksService["getRelated"]>(
    options.getRelated ??
      (() => Promise.resolve({ kind: "success", data: relatedFixture, maxAgeSeconds: 0 })),
  );
  const getCredits = jest.fn<TracksService["getCredits"]>(
    options.getCredits ??
      (() => Promise.resolve({ kind: "success", data: creditsFixture, maxAgeSeconds: 0 })),
  );
  const listPlaylistsWithTrack = jest.fn<PlaylistsService["listPlaylistsWithTrack"]>(
    options.listPlaylistsWithTrack ??
      (() => Promise.resolve({ kind: "success", data: { playlist_ids: [] }, maxAgeSeconds: 0 })),
  );
  const alreadyAdded: AddTrackResult = { alreadyThere: false };
  const addTrackToPlaylist = jest.fn<PlaylistsService["addTrackToPlaylist"]>(
    options.addTrackToPlaylist ??
      (() => Promise.resolve({ kind: "success", data: alreadyAdded, maxAgeSeconds: 0 })),
  );
  const createPlaylistWithTrack = jest.fn<PlaylistsService["createPlaylistWithTrack"]>(
    options.createPlaylistWithTrack ??
      (() =>
        Promise.resolve({
          kind: "success",
          data: { playlist: createdPlaylistFixture },
          maxAgeSeconds: 0,
        })),
  );
  const removeTrackFromPlaylist = jest.fn<PlaylistsService["removeTrackFromPlaylist"]>(
    options.removeTrackFromPlaylist ??
      (() => Promise.resolve({ kind: "success", data: null, maxAgeSeconds: 0 })),
  );
  const moveTrack = jest.fn<PlaylistsService["moveTrack"]>(
    options.moveTrack ?? (() => Promise.resolve({ kind: "success", data: null, maxAgeSeconds: 0 })),
  );
  const updatePlaylist = jest.fn<PlaylistsService["updatePlaylist"]>(
    options.updatePlaylist ??
      (() => Promise.resolve({ kind: "success", data: createdPlaylistFixture, maxAgeSeconds: 0 })),
  );
  const deletePlaylist = jest.fn<PlaylistsService["deletePlaylist"]>(
    options.deletePlaylist ??
      (() => Promise.resolve({ kind: "success", data: null, maxAgeSeconds: 0 })),
  );
  // The mirror: a set of liked ids and its listeners, so a toggle re-renders the hearts as the real one does.
  const liked = new Set<string>(options.likedIds ?? []);
  const likeListeners = new Set<() => void>();
  const notifyLikes = () => {
    likeListeners.forEach((listener) => {
      listener();
    });
  };
  const confirmedOutcome: LikeOutcome = { kind: "confirmed" };
  let confirmedListener: () => void = () => undefined;
  const likes = {
    isLiked: jest.fn<LikesService["isLiked"]>((trackId) => liked.has(trackId)),
    subscribe: jest.fn<LikesService["subscribe"]>((listener) => {
      likeListeners.add(listener);
      return () => {
        likeListeners.delete(listener);
      };
    }),
    onConfirmed: jest.fn<LikesService["onConfirmed"]>((listener) => {
      confirmedListener = listener;
      return () => undefined;
    }),
    setLiked: jest.fn<LikesService["setLiked"]>((track, value) => {
      if (value) liked.add(track.track_id);
      else liked.delete(track.track_id);
      notifyLikes();
      return options.likeOutcome?.() ?? Promise.resolve(confirmedOutcome);
    }),
    sync: jest.fn<LikesService["sync"]>(
      options.sync ?? (() => Promise.resolve({ kind: "success" })),
    ),
    clear: jest.fn<LikesService["clear"]>(
      options.clear ?? (() => Promise.resolve({ kind: "success" })),
    ),
  };
  const emitLikeConfirmed = () => {
    confirmedListener();
  };
  const storage = options.storage ?? memoryStorage();
  const log = makeLog();
  const aiKeyStore = options.aiKeyStore ?? memoryAiKeyStore().port;
  const aiKeyHttp: HttpPort = options.aiKeyHttp ?? {
    send: () => Promise.reject(new Error("unexpected AI key request")),
  };
  const aiAsk = jest.fn<(input: AiAskInput) => Promise<AiAskOutcome>>(
    options.aiAsk ?? (() => Promise.resolve({ kind: "failed", cause: "network" })),
  );
  const player = makePlayer();
  const resolve = jest.fn<StreamResolver["resolve"]>(
    options.resolve ?? ((id) => Promise.resolve({ kind: "resolved", url: `test://audio/${id}` })),
  );
  const unavailableTracks = options.unavailableTracks ?? createUnavailableTracks({ storage, log });
  const playback = createPlaybackController({
    player: player.port,
    streams: { resolve },
    log,
    unavailable: unavailableTracks,
  });
  const aiUnsavedPlaylists = options.aiUnsavedPlaylists ?? makeUnsavedStore();
  const aiHistory = makeAiHistory(aiUnsavedPlaylists, options.aiHistory);
  const aiPlaylistColors = { fill: jest.fn<AiPlaylistColors["fill"]>() };
  const core: Core = {
    ai: { resolveTracks, sendFeedback },
    aiChat: { ask: aiAsk },
    aiKey: createAiKeyService({ http: aiKeyHttp, store: aiKeyStore, storage, log }),
    activity: { listRecents, logPlay, registerRecent },
    album: { getAlbum },
    artists: { getArtist },
    auth,
    bugReports: {
      createBugReport,
      listMyBugReports,
      listBugReports,
      updateBugReportStatus,
    },
    releases: { listReleases },
    genres: { listGenres, listGenrePlaylists, listGenreCategories },
    library: { listLibrary, getSavedState, saveItem, removeItem },
    likes,
    log,
    onboarding: {
      listArtists: listOnboardingArtists,
      similar: similarArtists,
      complete: completeOnboarding,
      finish: finishOnboarding,
    },
    onboardingMark: createOnboardingMarkService({ storage, auth, log }),
    playback,
    playlists: {
      listPlaylists,
      createPlaylist,
      createAiPlaylist,
      getPlaylist,
      listPlaylistTracks,
      getLikedPlaylist,
      listLikedTracks,
      listPlaylistsWithTrack,
      addTrackToPlaylist,
      createPlaylistWithTrack,
      removeTrackFromPlaylist,
      moveTrack,
      updatePlaylist,
      deletePlaylist,
    },
    profile: { getMyProfile, updateMyProfile },
    publicShare: { getGenrePlaylist },
    aiCoverSeen: createAiCoverSeenService({ storage, log }),
    aiFeedbackDay: createAiFeedbackDayService({ storage, log }),
    aiMenuIntro: createAiMenuIntroService({ storage, log }),
    aiPlaylistColors,
    aiHistory: aiHistory.service,
    aiUnsavedPlaylists,
    autoplay: createAutoplayService({ storage, log }),
    recentSearches: createRecentSearchesService({ storage, log }),
    recommendations: { generate: generateRecommendations },
    search: { search },
    sheetNudge: options.sheetNudge ?? createSheetNudgeService(),
    tracks: { getUpNext, getLyrics, getRelated, getCredits },
    unavailableTracks,
  };
  return {
    core,
    auth,
    log,
    getMyProfile,
    updateMyProfile,
    listOnboardingArtists,
    similarArtists,
    completeOnboarding,
    finishOnboarding,
    generateRecommendations,
    listRecents,
    logPlay,
    registerRecent,
    createBugReport,
    listMyBugReports,
    listBugReports,
    updateBugReportStatus,
    listPlaylists,
    createPlaylist,
    createAiPlaylist,
    resolveTracks,
    sendFeedback,
    listLibrary,
    getSavedState,
    saveItem,
    removeItem,
    likes,
    emitLikeConfirmed,
    listGenres,
    listReleases,
    listGenrePlaylists,
    listGenreCategories,
    search,
    getAlbum,
    getArtist,
    getPlaylist,
    listPlaylistTracks,
    getLikedPlaylist,
    listLikedTracks,
    getGenrePlaylist,
    getUpNext,
    getLyrics,
    getRelated,
    getCredits,
    listPlaylistsWithTrack,
    addTrackToPlaylist,
    createPlaylistWithTrack,
    removeTrackFromPlaylist,
    moveTrack,
    updatePlaylist,
    deletePlaylist,
    storage,
    unavailableTracks,
    aiAsk,
    aiHistory: aiHistory.service,
    aiPlaylistColors,
    aiUnsavedPlaylists,
    playback,
    player,
    resolve,
  };
}

// The "service.method" of every faked service member of a core that was called: the screens that read no Beatly API assert this is empty. The device services are real, so only the jest.fn fakes count.
export function apiCalls(core: Core): string[] {
  const called: string[] = [];
  for (const [service, members] of Object.entries(core as unknown as Record<string, unknown>)) {
    if (typeof members !== "object" || members === null) continue;
    for (const [name, member] of Object.entries(members)) {
      // The AI history is local: it calls no API.
      if (service === "aiHistory") continue;
      // The color fill decides by itself whether to call: with nothing missing it asks nothing.
      if (service === "aiPlaylistColors") continue;
      // The likes mirror is local: its reads and its subscription call no API.
      if (service === "likes" && (name === "isLiked" || name === "subscribe")) continue;
      if (jest.isMockFunction(member) && member.mock.calls.length > 0) {
        called.push(`${service}.${name}`);
      }
    }
  }
  return called;
}

export function Wrapper({
  core,
  client,
  children,
}: {
  core: Core;
  client?: QueryClient;
  children: ReactNode;
}) {
  return (
    <CoreProvider core={core}>
      <QueryClientProvider client={client ?? createTestQueryClient()}>
        {children}
      </QueryClientProvider>
    </CoreProvider>
  );
}
