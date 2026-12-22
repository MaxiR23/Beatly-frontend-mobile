// INFO: public entry of @beatly/core: ports, the envelope, the HTTP client, the paginated helper, the services, the playback controller, the listening counter, the errors service, the playback error reporter, the stream resolver, the local database and its migrations, the likes mirror, the AI history, the AI key service, the images service and the fill of an AI playlist's missing colors.
export type {
  AuthChange,
  AuthFailure,
  AuthFailureReason,
  AuthPort,
  AuthResult,
  AuthStatus,
  EmailLink,
  SignInInput,
  SignUpInput,
  SignUpResult,
} from "./ports/auth.ts";
export type { HttpMethod, HttpPort, HttpRequest, HttpResponse } from "./ports/http.ts";
export type { AiKeyStorePort } from "./ports/aiKey.ts";
export type { ConfigPort } from "./ports/config.ts";
export type { DbExecutor, DbPort, SqlValue } from "./ports/db.ts";
export type { LogFields, LogPort } from "./ports/log.ts";
export type { NowPlaying, PlayerEvent, PlayerPort } from "./ports/player.ts";
export {
  apiReasonSchema,
  envelopeSchema,
  pageBlockSchema,
  paginatedSchema,
} from "./domain/envelope.ts";
export type { ApiReason, PageBlock } from "./domain/envelope.ts";
export type {
  ApiFailure,
  HttpOutcome,
  Success,
  TransportCause,
  TransportFailure,
} from "./http/outcome.ts";
export { DEFAULT_MAX_AGE_SECONDS, parseMaxAge } from "./http/cacheControl.ts";
export { DEFAULT_TIMEOUT_MS, createHttpClient } from "./http/client.ts";
export type { HttpClient, HttpClientDeps, QueryParams, RequestOptions } from "./http/client.ts";
export { fetchPage } from "./http/paginated.ts";
export type { FetchPageOptions, PageResult } from "./http/paginated.ts";
export { profileName, profileSchema } from "./domain/profile.ts";
export type { Profile } from "./domain/profile.ts";
export { createProfileService, profileReasonSchema } from "./services/profile.ts";
export type { ProfileReason, ProfileService, UpdateProfileInput } from "./services/profile.ts";
export {
  onboardingArtistSchema,
  onboardingCompletionSchema,
  onboardingSimilarSchema,
} from "./domain/onboarding.ts";
export type {
  OnboardingArtist,
  OnboardingCompletion,
  OnboardingSimilar,
} from "./domain/onboarding.ts";
export {
  recommendationSeedSchema,
  recommendationsSchema,
  recommendedAlbumSchema,
  recommendedArtistSchema,
  seedSectionItemSchema,
  seedSectionSchema,
} from "./domain/recommendations.ts";
export type {
  RecommendationSeed,
  Recommendations,
  RecommendedAlbum,
  RecommendedArtist,
  SeedSection,
  SeedSectionItem,
} from "./domain/recommendations.ts";
export { createRecommendationsService } from "./services/recommendations.ts";
export type { RecommendationsService } from "./services/recommendations.ts";
export {
  MAX_ONBOARDING_ARTISTS,
  MIN_ONBOARDING_ARTISTS,
  createOnboardingService,
} from "./services/onboarding.ts";
export type { OnboardingService } from "./services/onboarding.ts";
export {
  likedPlaylistSchema,
  playlistDetailSchema,
  ownedPlaylistIdsSchema,
  playlistListItemSchema,
  playlistSchema,
  playlistSourceSchema,
  playlistTrackSchema,
} from "./domain/playlist.ts";
export type {
  Playlist,
  LikedPlaylist,
  PlaylistDetail,
  PlaylistListItem,
  PlaylistTrack,
  OwnedPlaylistIds,
} from "./domain/playlist.ts";
export { publicGenrePlaylistSchema } from "./domain/public.ts";
export type { PublicGenrePlaylist } from "./domain/public.ts";
export { createPublicService } from "./services/public.ts";
export type { PublicService } from "./services/public.ts";
export {
  addTrackInputOf,
  createPlaylistsService,
  createTrackEditor,
} from "./services/playlists.ts";
export type {
  AddTrackInput,
  AddTrackResult,
  CreateAiPlaylistInput,
  CreatePlaylistInput,
  PlaylistsService,
  TrackEdit,
  TrackEditResult,
  TrackEditor,
  UpdatePlaylistInput,
} from "./services/playlists.ts";
export {
  BUG_REPORT_CATEGORIES,
  bugReportCategorySchema,
  bugReportEntityTypeSchema,
  bugReportSchema,
  bugReportStatusSchema,
  bugReportWithReporterSchema,
  bugReporterSchema,
} from "./domain/bugReport.ts";
export type {
  BugReport,
  BugReportCategory,
  BugReportEntityType,
  BugReportStatus,
  BugReportWithReporter,
  BugReporter,
} from "./domain/bugReport.ts";
export { createBugReportsService } from "./services/bugReports.ts";
export type { BugReportsService, CreateBugReportInput } from "./services/bugReports.ts";
export {
  libraryEntryKindSchema,
  libraryEntrySchema,
  libraryItemSchema,
  librarySavedStateSchema,
} from "./domain/library.ts";
export type { LibraryEntry, LibraryItem, LibrarySavedState } from "./domain/library.ts";
export {
  albumLibraryInputOf,
  artistLibraryInputOf,
  createLibraryService,
  genrePlaylistLibraryInputOf,
} from "./services/library.ts";
export type { LibraryItemInput, LibraryItemKind, LibraryService } from "./services/library.ts";
export { imageColorsResultSchema, imageTiersSchema } from "./domain/image.ts";
export type { ImageColorsResult, ImageTiers } from "./domain/image.ts";
export { createImagesService } from "./services/images.ts";
export type { ImagesService } from "./services/images.ts";
export { playEventSchema, recentEntitySchema, recentEntityTypeSchema } from "./domain/activity.ts";
export type { PlayEvent, RecentEntity } from "./domain/activity.ts";
export { createActivityService } from "./services/activity.ts";
export type { ActivityService, PlayInput, RecentInput } from "./services/activity.ts";
export { genreCategorySchema, genrePlaylistListItemSchema, genreSchema } from "./domain/genre.ts";
export type { Genre, GenrePlaylistListItem } from "./domain/genre.ts";
export { createGenresService } from "./services/genres.ts";
export type { GenresService } from "./services/genres.ts";
export { newReleaseSchema } from "./domain/release.ts";
export type { NewRelease } from "./domain/release.ts";
export { createReleasesService } from "./services/releases.ts";
export type { ReleasesService } from "./services/releases.ts";
export type { StoragePort } from "./ports/storage.ts";
export {
  searchAlbumSchema,
  searchArtistRefSchema,
  searchArtistSchema,
  searchResultSchema,
  searchSongSchema,
  trackArtistRefSchema,
  trackArtistsSchema,
} from "./domain/search.ts";
export type {
  SearchAlbum,
  SearchArtist,
  SearchArtistRef,
  SearchResult,
  SearchSong,
  TrackArtistRef,
  TrackArtists,
} from "./domain/search.ts";
export { albumRefSchema, albumSchema, albumTrackSchema } from "./domain/album.ts";
export type { Album, AlbumRef, AlbumTrack } from "./domain/album.ts";
export { createAlbumService } from "./services/album.ts";
export type { AlbumService } from "./services/album.ts";
export {
  artistSchema,
  artistSingleSchema,
  artistSongSchema,
  relatedArtistSchema,
} from "./domain/artist.ts";
export type { Artist, ArtistSingle, ArtistSong, RelatedArtist } from "./domain/artist.ts";
export { createArtistsService } from "./services/artists.ts";
export type { ArtistsService } from "./services/artists.ts";
export { createSearchService } from "./services/search.ts";
export type { SearchService } from "./services/search.ts";
export {
  RECENT_SEARCHES_KEY,
  RECENT_SEARCHES_LIMIT,
  createRecentSearchesService,
} from "./services/recentSearches.ts";
export type {
  RecentSearchesOutcome,
  RecentSearchesService,
  StorageFailure,
} from "./services/recentSearches.ts";
export {
  PREVIOUS_RESTARTS_AFTER_SECONDS,
  UNAVAILABLE_REASON,
  createPlaybackController,
} from "./services/playback.ts";
export {
  UNAVAILABLE_TRACKS_KEY,
  UNAVAILABLE_TRACKS_LIMIT,
  createUnavailableTracks,
} from "./services/unavailableTracks.ts";
export type { UnavailableTracks } from "./services/unavailableTracks.ts";
export type {
  PlayableTrack,
  PlaybackController,
  PlaybackFailure,
  PlaybackSource,
  PlaybackState,
  PlaybackStatus,
  StreamFailureCause,
  StreamResolution,
  StreamResolver,
  UnplayableReason,
} from "./services/playback.ts";
export { AI_SELECTION_KEY, createAiKeyService } from "./services/aiKey.ts";
export { CLAUDE_KEYS_PAGE_URL } from "./services/aiClaude.ts";
export { OPENAI_KEYS_PAGE_URL } from "./services/aiOpenAi.ts";
export { GEMINI_KEYS_PAGE_URL } from "./services/aiGemini.ts";
export type {
  AiKeyActive,
  AiKeyRemoveOutcome,
  AiKeySaveOutcome,
  AiKeyService,
  AiKeyStatus,
  AiKeyStatusOutcome,
  AiModelChoices,
  AiModelsOutcome,
} from "./services/aiKey.ts";
export { AI_PROVIDERS } from "./services/aiProvider.ts";
export type {
  AiGenerateOutcome,
  AiGenerateRequest,
  AiModel,
  AiProviderClient,
  AiProviderId,
  AiTurn,
} from "./services/aiProvider.ts";
export {
  AI_HISTORY_LIMIT,
  AI_MAX_MESSAGE_CHARS,
  AI_MAX_OUTPUT_TOKENS,
  AI_TIMEOUT_MS,
  createAiChatService,
} from "./services/aiChat.ts";
export type {
  AiAskInput,
  AiAskOutcome,
  AiChatMessage,
  AiChatService,
  AiTrackContext,
} from "./services/aiChat.ts";
export { AI_SYSTEM_INSTRUCTIONS } from "./services/aiInstructions.ts";
export {
  AI_COVER_FAMILIES,
  AI_LIMITS,
  aiCoverSchema,
  aiReplyJsonSchema,
  aiReplySchema,
  aiTrackSchema,
} from "./domain/aiReply.ts";
export type { AiCover, AiCoverFamily, AiReply, AiTrack } from "./domain/aiReply.ts";
export { hasControlCharacters, resolveTracksResultSchema } from "./domain/ai.ts";
export type { ResolveTracksResult } from "./domain/ai.ts";
export { createAiService } from "./services/ai.ts";
export type { AiFeedbackInput, AiService } from "./services/ai.ts";
export { AI_FEEDBACK_LIMITS, AI_FEEDBACK_MOODS, AI_FEEDBACK_REASONS } from "./domain/ai.ts";
export type { AiFeedbackMood, AiFeedbackReason } from "./domain/ai.ts";
export { AI_FEEDBACK_DAY_KEY, createAiFeedbackDayService } from "./services/aiFeedbackDay.ts";
export type { AiFeedbackDayOutcome, AiFeedbackDayService } from "./services/aiFeedbackDay.ts";
export { STREAM_CONTAINERS, chooseStreamFormat, createStreamResolver } from "./services/streams.ts";
export type { ChosenStreamFormat, StreamFormat, StreamPlatform } from "./services/streams.ts";
export {
  creditSectionSchema,
  trackCreditsSchema,
  lyricsLineSchema,
  lyricsSchema,
  trackLyricsSchema,
  trackRefSchema,
  trackRelatedSchema,
  upNextSchema,
} from "./domain/track.ts";
export type {
  LyricsLine,
  Lyrics,
  TrackCredits,
  CreditSection,
  TrackLyrics,
  TrackRef,
  TrackRelated,
  UpNext,
} from "./domain/track.ts";
export { createTracksService, upNextSourceOf } from "./services/tracks.ts";
export type { TracksService, UpNextSource } from "./services/tracks.ts";
export {
  AI_COVERS_SEEN_KEY,
  AI_COVERS_SEEN_LIMIT,
  createAiCoverSeenService,
} from "./services/aiCoverSeen.ts";
export type {
  AiCoverPlace,
  AiCoverSeenFailure,
  AiCoverSeenOutcome,
  AiCoverSeenService,
} from "./services/aiCoverSeen.ts";
export { AI_MENU_INTRO_KEY, createAiMenuIntroService } from "./services/aiMenuIntro.ts";
export type {
  AiMenuIntroFailure,
  AiMenuIntroOutcome,
  AiMenuIntroService,
} from "./services/aiMenuIntro.ts";
export { AUTOPLAY_KEY, createAutoplayService } from "./services/autoplay.ts";
export type { AutoplayOutcome, AutoplayService } from "./services/autoplay.ts";
export { ONBOARDING_MARK_KEY, createOnboardingMarkService } from "./services/onboardingMark.ts";
export type { OnboardingMarkOutcome, OnboardingMarkService } from "./services/onboardingMark.ts";
export { createAiUnsavedPlaylists } from "./services/aiUnsavedPlaylists.ts";
export { createAiHistoryService } from "./services/aiHistory.ts";
export type {
  AiConversation,
  AiConversationRef,
  AiHistoryOutcome,
  AiHistoryService,
  AiHistoryUsage,
  AiRenameOutcome,
} from "./services/aiHistory.ts";
export { AI_CONVERSATION_TITLE_MAX, groupAiConversations } from "./domain/aiHistory.ts";
export type {
  AiConversationGroups,
  AiConversationListItem,
  AiHistoryEntry,
  AiPlaylistOrigin,
  AiPlaylistVote,
  AiResolution,
} from "./domain/aiHistory.ts";
export type { AiUnsavedPlaylists, UnsavedAiPlaylist } from "./services/aiUnsavedPlaylists.ts";
export {
  COLORS_FIRST_ASK_MS,
  COLORS_RETRY_DELAYS_MS,
  createAiPlaylistColors,
} from "./services/aiPlaylistColors.ts";
export type { AiPlaylistColors } from "./services/aiPlaylistColors.ts";
export { createSheetNudgeService } from "./services/sheetNudge.ts";
export type { SheetNudgeService } from "./services/sheetNudge.ts";
export {
  MAX_LISTEN_STEP_SECONDS,
  PLAY_AFTER_SECONDS,
  createListeningCounter,
} from "./services/listening.ts";
export { MIGRATIONS, migrate } from "./db/migrations.ts";
export type { MigrateOutcome, Migration } from "./db/migrations.ts";
export { likeSchema } from "./domain/like.ts";
export type { Like } from "./domain/like.ts";
export {
  LIKE_RETRY_DELAYS_MS,
  LIKE_SEND_DELAY_MS,
  createLikesService,
  likeInputOf,
} from "./services/likes.ts";
export type { LikeInput, LikeOutcome, LikesService, LikesSyncOutcome } from "./services/likes.ts";
export { createErrorsService } from "./services/errors.ts";
export type { ErrorsService, PlaybackErrorReport, PlaybackErrorStage } from "./services/errors.ts";
export {
  PLAYBACK_ERROR_LIMITS,
  PLAYBACK_ERROR_MESSAGES,
  createPlaybackErrorReporter,
} from "./services/playbackErrors.ts";
export type { PlaybackDevice } from "./services/playbackErrors.ts";
