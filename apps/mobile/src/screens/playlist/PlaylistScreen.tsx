// INFO: a playlist, own, liked or genre by its source param: the detail base with its cover, title, creator, description, meta line and tracks paged by infinite scroll for own and liked (skeleton rows under the last track while the next page loads); a genre playlist's header and tracks come in one request; unavailable for playlist_not_found; every track has a menu button, with remove from this playlist inside an own playlist; a row under the header plays the whole list from its first track or shuffled from a random one (two pills on the liked playlist), shuffle disabled under two tracks by the backend's count (total_count for own and liked, track_count for genre), loading every remaining page of an own or liked playlist first (leaving the screen before they arrive cancels the start), and a genre playlist can be saved to the library; an unsaved AI playlist (route playlist-ai, read from core's in-memory store, which only asks for the colors its songs lack (ADR 042): the AI cover, Beatly, the song count with no duration, the same rows, play and shuffle under the ai source, Guardar in the side slot, which saves it and replaces the route with the saved playlist, a failed save drawing the error notice, once saved, from any screen of it, it draws the saved playlist; unavailable only when it was dropped from the store), an own AI playlist (source ai) shows Beatly as its creator and its family cover as the hero, which plays its entrance only the first time on this device (the screen waits for that read before drawing) and registers its recent with Beatly as the subtitle; the play button pauses and resumes the playlist while it is the playback source and the current track's rows are marked; a list plays under the source kind of its playlist kind (own, genre or liked); starting a list registers it as a recent; a track skipped as unavailable on this device is dimmed, unpressable, without menu and announced as not available, and play and shuffle skip it; an own playlist's action row ends with an options button that opens a sheet on both platforms to edit its title and description in a sheet, open the edit mode of its tracks, or delete it after a native confirmation, which goes back; a failed delete shows the error notice and playback is never touched; behind it, the wash is the AI cover's own color (aiCoverWash) for an AI cover, saved or not, and otherwise the first picture's color.
import {
  genrePlaylistLibraryInputOf,
  profileName,
  type AiCover,
  type ImageTiers,
  type PlayableTrack,
  type PlaylistTrack,
  type SearchSong,
  type UnsavedAiPlaylist,
} from "@beatly/core";
import { color, layout, motion, radius, spacing } from "@beatly/ui";
import {
  Avatar,
  DetailActions,
  DetailScreen,
  EmptyState,
  IconButton,
  MediaRow,
  Notice,
  Picture,
  Text,
  aiCoverWash,
  type DetailBody,
  type AiCoverSpec,
  type DetailRow,
} from "@beatly/ui/native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import brandIcon from "../../../assets/brand-icon.png";
import { useT } from "../../adapters/i18n.ts";
import { queryFailure } from "../../queries/failureCause.ts";
import { OutcomeError } from "../../queries/outcomeError.ts";
import {
  usePlaylistHeader,
  usePlaylistTracks,
  type PlaylistHeader,
} from "../../queries/usePlaylist.ts";
import { useLibrarySaved, useSetSaved } from "../../queries/useLibrary.ts";
import { useAiCoverAnimation } from "../../queries/useAiCoverSeen.ts";
import { useDeletePlaylist, useSaveAiPlaylist } from "../../queries/usePlaylists.ts";
import { useProfile } from "../../queries/useProfile.ts";
import { useOnline } from "../../queries/useOnline.ts";
import { useRegisterRecent } from "../../queries/useRecents.ts";
import { EditPlaylistSheet } from "./EditPlaylistSheet.tsx";
import { useSheetPresence } from "../trackMenu/useSheetPresence.ts";
import { PlaylistOptionsSheet } from "./PlaylistOptionsSheet.tsx";
import type { PlaylistOptionKey } from "./playlistOptions.ts";
import { playlistMeta } from "./playlistMeta.ts";
import { playbackKindOf, playlistSource, type ScreenSource } from "./playlistSource.ts";
import {
  useAiSavedId,
  useFillAiColors,
  useUnsavedAiPlaylist,
} from "../aiChat/useUnsavedAiPlaylist.ts";
import { clearPlayStart, failPlayStart } from "../connection/playStart.ts";
import { useFailureCopy } from "../failure/useFailureCopy.ts";
import { toQueue, wholeQueue } from "../player/queue.ts";
import { useListPlayback, useNowPlaying } from "../player/useNowPlaying.ts";
import { usePlaybackActions } from "../player/usePlayback.ts";
import { useUnavailableTracks } from "../player/useUnavailableTracks.ts";
import { useTabBarClearance } from "../player/useTabBarClearance.ts";
import { TrackMenuButton } from "../trackMenu/TrackMenuButton.tsx";
import { TrackMenuHost } from "../trackMenu/TrackMenuHost.tsx";

// The track as playback and the menu see it.
const toPlayable = (track: PlaylistTrack | SearchSong): PlayableTrack => ({
  trackId: track.track_id,
  title: track.title,
  artists: track.artists,
  album: track.album,
  albumId: track.album_id,
  coverUrl: track.thumbnail_url,
  image: track.image,
  durationSeconds: track.duration_seconds,
});

function isNotFound(error: unknown): boolean {
  return (
    error instanceof OutcomeError &&
    error.outcome.kind === "api_failure" &&
    error.outcome.reason === "playlist_not_found"
  );
}

type ScreenData = PlaylistHeader | { source: "ai"; playlist: UnsavedAiPlaylist };

// The route's source param picks an API playlist; the unsaved AI playlist's route passes source="ai" itself.
export function PlaylistScreen({ source: forced }: { source?: "ai" } = {}) {
  const t = useT("playlist");
  const tc = useT("common");
  const failureCopy = useFailureCopy();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabBarClearance = useTabBarClearance();
  const playback = usePlaybackActions();
  const unavailable = useUnavailableTracks();
  const registerRecent = useRegisterRecent();
  const online = useOnline();
  // The retry of a failed play all runs from an older render: it reads the connection as it is now.
  const onlineNow = useRef(online);
  useEffect(() => {
    onlineNow.current = online;
  }, [online]);
  const { id: routeId = "", source } = useLocalSearchParams<{ id?: string; source?: string }>();
  // An ai route whose playlist was saved (here or on another screen) draws the saved playlist.
  const savedAs = useAiSavedId(forced === "ai" ? routeId : null);
  const id = savedAs ?? routeId;
  const kind: ScreenSource = savedAs !== null ? "user" : (forced ?? playlistSource(source));
  const api = kind !== "ai";
  const apiKind = kind === "ai" ? "user" : kind;
  const playbackKind = playbackKindOf(kind);
  const header = usePlaylistHeader(apiKind, id, api);
  const tracks = usePlaylistTracks(apiKind, id, api);
  const saveAi = useSaveAiPlaylist();
  const stored = useUnsavedAiPlaylist(kind === "ai" ? id : null);
  const unsaved: UnsavedAiPlaylist | null = stored;
  useFillAiColors(kind === "ai" ? id : null);
  const data: ScreenData | undefined =
    kind === "ai"
      ? unsaved === null
        ? undefined
        : { source: "ai", playlist: unsaved }
      : header.data;
  const saved = useLibrarySaved("playlist", id, kind === "genre");
  const setSaved = useSetSaved("playlist", id);
  const nowPlaying = useNowPlaying();
  const listPlayback = useListPlayback(playbackKind, id);
  const [starting, setStarting] = useState<"play" | "shuffle" | null>(null);
  // Leaving the screen while the pages load cancels the start.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearPlayStart(id);
    };
  }, [id]);
  const sheet = useSheetPresence<"options" | "edit">();
  const [failed, setFailed] = useState<{ at: number } | null>(null);
  const deletion = useDeletePlaylist();
  useEffect(() => {
    if (failed === null) return;
    const timer = setTimeout(() => {
      setFailed(null);
    }, motion.duration.notice);
    return () => {
      clearTimeout(timer);
    };
  }, [failed]);
  // An own playlist the AI made: Beatly as its creator and its family cover, entering once per device.
  const aiCover: AiCover | null =
    data?.source === "user" || data?.source === "ai" ? data.playlist.cover : null;
  const coverTarget =
    aiCover === null
      ? null
      : { kind: kind === "ai" ? ("unsaved" as const) : ("saved" as const), id };
  const coverEntrance = useAiCoverAnimation(coverTarget, "header");
  const profile = useProfile(api);
  const owner = profile.data ? profileName(profile.data) : null;

  // The cover of each kind.
  let cover: { images: readonly ImageTiers[]; icon?: "heart"; aiCover?: AiCoverSpec } = {
    images: [],
  };
  // The legacy url the write routes take; never drawn.
  let coverUrl: string | null = null;
  if (data?.source === "genre") {
    const { thumbnails, thumbnail_url, mosaic, image } = data.playlist;
    cover = { images: mosaic.length > 0 ? mosaic : image !== null ? [image] : [] };
    coverUrl = thumbnails[0] ?? thumbnail_url;
  } else if (data?.source === "ai") {
    cover = {
      images: [],
      aiCover: {
        family: data.playlist.cover.family,
        hue: data.playlist.cover.hue,
        title: data.playlist.title,
        mark: tc("brand"),
        animate: coverEntrance.animate,
        onEntered: coverEntrance.entered,
      },
    };
  } else if (data?.source === "user") {
    cover = { images: data.playlist.mosaic };
    if (aiCover !== null) {
      cover.aiCover = {
        family: aiCover.family,
        hue: aiCover.hue,
        title: data.playlist.title,
        mark: tc("brand"),
        animate: coverEntrance.animate,
        onEntered: coverEntrance.entered,
      };
    }
    coverUrl = data.playlist.thumbnail_urls[0] ?? null;
  } else if (data?.source === "liked") {
    cover = { images: [], icon: "heart" };
  }
  // An AI cover draws its own background color; any other cover takes its first picture's.
  const wash = aiCover !== null ? aiCoverWash(aiCover) : (cover.images[0]?.color ?? null);

  function goBack() {
    // A deep link has nothing to go back to, so it lands on home.
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  // Only an own playlist has options; before its header arrives both are no-ops.
  const own = data?.source === "user" ? data.playlist : null;

  const confirmDelete = () => {
    if (own === null) return;
    Alert.alert(t("delete.title", { title: own.title }), t("delete.message"), [
      { text: t("delete.cancel"), style: "cancel" },
      {
        text: t("delete.confirm"),
        style: "destructive",
        onPress: () => {
          if (deletion.isPending) return;
          deletion.mutate(id, {
            onSuccess: goBack,
            onError: () => {
              setFailed({ at: Date.now() });
            },
          });
        },
      },
    ]);
  };

  const selectOption = (key: PlaylistOptionKey) => {
    if (key === "edit") {
      sheet.show("edit");
    } else if (key === "editTracks") {
      sheet.hide();
      router.push({ pathname: "/playlist-edit/[id]", params: { id } });
    } else {
      sheet.hide();
      confirmDelete();
    }
  };

  const notFound =
    kind === "ai" ? unsaved === null : isNotFound(header.error) || isNotFound(tracks.error);

  const failure = queryFailure(header, tracks);

  let body: DetailBody;
  if (notFound) {
    body = { kind: "unavailable", message: t("notFound") };
  } else if (failure !== null) {
    body = {
      kind: "error",
      cause: failure,
      ...failureCopy(failure),
      onRetry: () => {
        if (header.isError) void header.refetch();
        if (tracks.isError) void tracks.refetch();
      },
    };
  } else if (
    data === undefined ||
    ((kind === "user" || kind === "liked") && !tracks.isSuccess) ||
    (coverTarget !== null && !coverEntrance.ready)
  ) {
    body = { kind: "loading", label: tc("loading") };
  } else {
    const list: readonly (PlaylistTrack | SearchSong)[] =
      data.source === "genre"
        ? data.playlist.tracks
        : data.source === "ai"
          ? data.playlist.songs
          : (tracks.data ?? []);
    let title: string;
    let creator: { mark: "avatar" | "brand"; name: string } | null = null;
    let description: string | null = null;
    let meta: Parameters<typeof playlistMeta>[0];
    if (data.source === "user") {
      title = data.playlist.title;
      creator =
        data.playlist.source === "ai"
          ? { mark: "brand", name: tc("brand") }
          : owner !== null
            ? { mark: "avatar", name: owner }
            : null;
      description = data.playlist.description;
      meta = {
        visibility: data.playlist.is_public ? "public" : "private",
        count: data.playlist.total_count,
        durationSeconds: data.playlist.total_duration_seconds,
      };
    } else if (data.source === "ai") {
      title = data.playlist.title;
      creator = { mark: "brand", name: tc("brand") };
      meta = { visibility: null, count: data.playlist.songs.length, durationSeconds: null };
    } else if (data.source === "liked") {
      // The liked title is an identifier, not a display string.
      title = t("liked");
      meta = {
        visibility: null,
        count: data.playlist.total_count,
        durationSeconds: data.playlist.total_duration_seconds,
      };
    } else {
      title = data.playlist.title;
      creator = { mark: "brand", name: tc("brand") };
      description = data.playlist.description;
      meta = {
        visibility: null,
        count: data.playlist.track_count,
        durationSeconds: data.playlist.total_duration_seconds,
      };
    }

    // A mode sets the shuffle flag first, because playList reads it on entry; a row tap leaves it alone.
    const start = (
      queue: { tracks: PlayableTrack[]; index: number } | null,
      mode?: "play" | "shuffle",
    ) => {
      if (queue === null) return;
      if (mode !== undefined) playback.setShuffle(mode === "shuffle");
      void playback.playList(queue.tracks, queue.index, { kind: playbackKind, id, name: title });
      // An unsaved playlist is not known to the API: no recent points at its id.
      if (data.source === "ai") return;
      let subtitle: string | null = null;
      if (data.source === "user") subtitle = data.playlist.source === "ai" ? tc("brand") : owner;
      else if (data.source === "genre") subtitle = tc("brand");
      registerRecent.mutate({
        entity_type: "playlist",
        entity_id: data.playlist.id,
        metadata: {
          title,
          subtitle,
          thumbnail_url: coverUrl,
          kind: data.source,
        },
      });
    };

    // Own and liked lists page: the whole list is loaded first. A failed page puts the query in
    // error, which draws the error body; a screen that went away starts nothing.
    // The track as playback sees it: null when it was skipped as unavailable on this device.
    const playable = (track: PlaylistTrack | SearchSong) =>
      unavailable.has(track.track_id) ? null : toPlayable(track);
    const startWhole = async (mode: "play" | "shuffle") => {
      // Offline, play all fails at once instead of waiting on a paused page (owner change 2).
      if (
        data.source !== "genre" &&
        data.source !== "ai" &&
        !onlineNow.current &&
        tracks.hasNextPage
      ) {
        failPlayStart({
          owner: id,
          sourceStart: playback.getState().sourceStart,
          retry: () => void startWhole(mode),
        });
        return;
      }
      setStarting(mode);
      const whole =
        data.source === "genre" || data.source === "ai"
          ? ({ kind: "loaded", items: list } as const)
          : await tracks.loadAll(() => !mounted.current);
      if (mounted.current) setStarting(null);
      if (whole.kind !== "loaded") return;
      start(wholeQueue(whole.items, playable, mode === "play" ? "first" : "random"), mode);
    };

    const rows: DetailRow[] = list.map((track, position) => {
      const available = !unavailable.has(track.track_id);
      return {
        key: `${track.track_id}:${String("position" in track ? track.position : position)}`,
        element: (
          <MediaRow
            testID="playlist-track"
            size="regular"
            shape="square"
            title={track.title}
            subtitle={
              track.artists.length > 0
                ? track.artists.map((a) => a.name).join(t("artistSeparator"))
                : undefined
            }
            images={track.image !== null ? [track.image] : []}
            available={available}
            unavailableLabel={t("trackUnavailable", { title: track.title })}
            onPress={
              available
                ? () => {
                    start(toQueue(list, position, playable));
                  }
                : undefined
            }
            nowPlaying={nowPlaying.of(track.track_id)}
            reduceMotion={nowPlaying.reduceMotion}
            trailing={available ? <TrackMenuButton track={toPlayable(track)} /> : undefined}
          />
        ),
      };
    });

    body = {
      kind: "ready",
      title,
      cover,
      washColor: wash,
      rows,
      onEndReached: tracks.loadMore,
      loadingMore: tracks.isFetchingNextPage ? { label: tc("loading") } : undefined,
      children: (
        <View style={styles.info} testID="playlist-info">
          {creator !== null ? (
            <View style={styles.creator} testID="playlist-creator">
              {creator.mark === "avatar" ? (
                <Avatar name={creator.name} size="creator" />
              ) : (
                <View style={styles.brandMark}>
                  <Picture
                    source={brandIcon}
                    style={styles.brandMarkImage}
                    contentFit="contain"
                    accessibilityIgnoresInvertColors
                    accessible={false}
                  />
                </View>
              )}
              <Text variant="rowTitle" tone="secondary">
                {creator.name}
              </Text>
            </View>
          ) : null}
          {description !== null && description !== "" ? (
            <Text tone="secondary">{description}</Text>
          ) : null}
          <Text variant="meta" tone="tertiary">
            {playlistMeta(meta, t)}
          </Text>
        </View>
      ),
      actions: (
        <DetailActions
          testID="playlist-actions"
          variant={data.source === "liked" ? "wide" : "centered"}
          play={{
            state: listPlayback,
            label: t("play"),
            pauseLabel: t("pause"),
            busy: starting === "play",
            onStart: () => {
              void startWhole("play");
            },
            onToggle: () => {
              void playback.toggle();
            },
          }}
          reduceMotion={nowPlaying.reduceMotion}
          shuffle={{
            label: t("shuffle"),
            busy: starting === "shuffle",
            // Shuffle needs two tracks: the backend's total (own and liked page, so never the loaded list), the genre playlist's count.
            disabled: meta.count < 2,
            onPress: () => {
              void startWhole("shuffle");
            },
          }}
          disabled={list.length === 0}
          {...(data.source === "user"
            ? {
                options: (
                  <IconButton
                    icon="more"
                    accessibilityLabel={t("options.more")}
                    onPress={() => {
                      sheet.show("options");
                    }}
                  />
                ),
              }
            : {})}
          {...(data.source === "ai"
            ? {
                save: {
                  label: t("save"),
                  saved: saveAi.isSuccess,
                  disabled: saveAi.isPending || saveAi.isSuccess,
                  onPress: () => {
                    saveAi.mutate(
                      {
                        unsavedId: id,
                        input: {
                          title: data.playlist.title,
                          cover: data.playlist.cover,
                          songs: data.playlist.songs,
                        },
                      },
                      {
                        onSuccess: (savedPlaylist) => {
                          router.replace({
                            pathname: "/playlist/[id]",
                            params: { id: savedPlaylist.id },
                          });
                        },
                        onError: () => {
                          setFailed({ at: Date.now() });
                        },
                      },
                    );
                  },
                },
              }
            : {})}
          {...(data.source === "genre"
            ? {
                save: {
                  label: saved.data === true ? t("unsave") : t("save"),
                  saved: saved.data === true,
                  disabled: !saved.isSuccess,
                  onPress: () => {
                    if (setSaved.isPending) return;
                    setSaved.mutate({
                      saved: saved.data !== true,
                      input: genrePlaylistLibraryInputOf(id, data.playlist.title, coverUrl),
                    });
                  },
                },
              }
            : {})}
        />
      ),
      empty: <EmptyState icon="music" message={t("empty")} />,
    };
  }

  return (
    <TrackMenuHost
      ownPlaylistId={kind === "user" ? id : null}
      onOpenArtist={(artistId) => {
        router.push({ pathname: "/artist/[id]", params: { id: artistId } });
      }}
      onOpenAlbum={(albumId) => {
        router.push({ pathname: "/album/[id]", params: { id: albumId } });
      }}
      bottomInset={tabBarClearance}
    >
      <DetailScreen
        reduceMotion={nowPlaying.reduceMotion}
        testID="playlist"
        body={body}
        backLabel={t("back")}
        onBack={goBack}
        topInset={insets.top}
        bottomInset={tabBarClearance}
      />
      {sheet.current === "options" ? (
        <PlaylistOptionsSheet
          visible={sheet.visible}
          onClosed={sheet.closed}
          onSelect={selectOption}
          onClose={() => {
            sheet.hide();
          }}
        />
      ) : null}
      {sheet.current === "edit" && own !== null ? (
        <EditPlaylistSheet
          visible={sheet.visible}
          onClosed={sheet.closed}
          playlist={own}
          onClose={() => {
            sheet.hide();
          }}
        />
      ) : null}
      {failed !== null ? (
        <View
          pointerEvents="none"
          style={[styles.notice, { bottom: tabBarClearance + spacing.md }]}
          testID="playlist-notice"
        >
          <Notice floating tone="error" message={tc("error.generic")} />
        </View>
      ) : null}
    </TrackMenuHost>
  );
}

const styles = StyleSheet.create({
  info: { paddingHorizontal: layout.gutter, gap: spacing.xs },
  creator: { flexDirection: "row", alignItems: "center", gap: layout.creatorGap },
  notice: { position: "absolute", left: layout.gutter, right: layout.gutter },
  brandMark: {
    width: layout.creatorMark,
    height: layout.creatorMark,
    borderRadius: radius.full,
    backgroundColor: color.accent.primary,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  brandMarkImage: { width: layout.creatorMark, height: layout.creatorMark },
});
