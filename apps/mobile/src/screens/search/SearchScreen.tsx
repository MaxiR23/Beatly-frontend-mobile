// INFO: the search tab: recent queries kept on the device while the field is empty, and the top artist, songs (each with a menu button) and albums of GET /search once it has text; the current track's song row is marked; a song skipped as unavailable on this device is dimmed, unpressable, without menu and announced as not available, and a press on another song starts a queue without it.
import type { CarouselItem } from "@beatly/ui/native";
import type { PlayableTrack, SearchAlbum, SearchArtistRef, SearchSong } from "@beatly/core";
import { color, layout, spacing } from "@beatly/ui";
import {
  Carousel,
  EmptyState,
  Link,
  LoadingState,
  MediaRow,
  RecentRow,
  RowSection,
  SearchBar,
  Text,
  ErrorText,
} from "@beatly/ui/native";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useT } from "../../adapters/i18n.ts";
import { queryFailure } from "../../queries/failureCause.ts";
import {
  useAddRecentSearch,
  useClearRecentSearches,
  useRecentSearches,
  useRemoveRecentSearch,
} from "../../queries/useRecentSearches.ts";
import { useSearch } from "../../queries/useSearch.ts";
import { FailureState } from "../failure/FailureState.tsx";
import { AccountButton } from "../account/AccountButton.tsx";
import { formatDuration } from "./formatDuration.ts";
import { useDebouncedValue } from "./useDebouncedValue.ts";
import { toQueue } from "../player/queue.ts";
import { useNowPlaying } from "../player/useNowPlaying.ts";
import { usePlaybackActions } from "../player/usePlayback.ts";
import { useUnavailableTracks } from "../player/useUnavailableTracks.ts";
import { useTabBarClearance } from "../player/useTabBarClearance.ts";
import { TrackMenuButton } from "../trackMenu/TrackMenuButton.tsx";
import { TrackMenuHost } from "../trackMenu/TrackMenuHost.tsx";

export const SEARCH_DEBOUNCE_MS = 300;

// The song as playback and the menu see it.
const toPlayable = (song: SearchSong): PlayableTrack => ({
  trackId: song.track_id,
  title: song.title,
  artists: song.artists,
  album: song.album,
  albumId: song.album_id,
  coverUrl: song.thumbnail_url,
  image: song.image,
  durationSeconds: song.duration_seconds,
});

export function SearchScreen() {
  const t = useT("search");
  const tc = useT("common");
  const router = useRouter();
  const tabBarClearance = useTabBarClearance();
  const playback = usePlaybackActions();
  const unavailable = useUnavailableTracks();
  const nowPlaying = useNowPlaying();
  const [text, setText] = useState("");
  const trimmed = text.trim();
  const debounced = useDebouncedValue(trimmed, SEARCH_DEBOUNCE_MS);
  const active = trimmed === "" ? "" : debounced;

  const results = useSearch(active);
  const recents = useRecentSearches();
  const add = useAddRecentSearch();
  const remove = useRemoveRecentSearch();
  const clear = useClearRecentSearches();

  const clearance = { paddingBottom: tabBarClearance };

  const artistNames = (artists: readonly SearchArtistRef[]) =>
    artists.map((a) => a.name).join(t("song.artistSeparator"));
  const songMeta = (song: SearchSong) =>
    song.artists.length === 0
      ? formatDuration(song.duration_seconds)
      : t("song.meta", {
          artists: artistNames(song.artists),
          duration: formatDuration(song.duration_seconds),
        });
  const toAlbumItem = (album: SearchAlbum): CarouselItem => ({
    key: album.id,
    title: album.title,
    subtitle: album.artists.length > 0 ? artistNames(album.artists) : undefined,
    images: album.image !== null ? [album.image] : [],
    shape: "square",
    onPress: () => {
      router.push({ pathname: "/album/[id]", params: { id: album.id } });
    },
  });

  const recentsFailure = queryFailure(recents);
  const resultsFailure = queryFailure(results);

  let body;
  if (trimmed === "") {
    if (recentsFailure !== null) {
      body = (
        <View style={[styles.state, clearance]}>
          <FailureState cause={recentsFailure} onRetry={() => void recents.refetch()} />
          <View style={styles.recoverAction}>
            <Link
              label={t("recent.clearAll")}
              onPress={() => {
                clear.mutate();
              }}
            />
          </View>
        </View>
      );
    } else if (!recents.isSuccess) {
      body = (
        <View style={[styles.state, clearance]}>
          <LoadingState label={tc("loading")} />
        </View>
      );
    } else if (recents.data.length === 0) {
      body = (
        <View style={[styles.state, clearance]}>
          <EmptyState icon="search" message={t("recent.empty")} />
        </View>
      );
    } else {
      body = (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={clearance}
        >
          <RowSection
            title={t("recent.title")}
            action={
              <Link
                label={t("recent.clearAll")}
                onPress={() => {
                  clear.mutate();
                }}
              />
            }
            testID="search-recents"
          >
            {recents.data.map((query) => (
              <RecentRow
                key={query}
                label={query}
                onPress={() => {
                  setText(query);
                  add.mutate(query);
                }}
                removeLabel={t("recent.remove", { query })}
                onRemove={() => {
                  remove.mutate(query);
                }}
              />
            ))}
          </RowSection>
        </ScrollView>
      );
    }
  } else if (active !== "" && resultsFailure !== null) {
    body = (
      <View style={[styles.state, clearance]}>
        <FailureState cause={resultsFailure} onRetry={() => void results.refetch()} />
      </View>
    );
  } else if (active === "" || !results.isSuccess) {
    body = (
      <View style={[styles.state, clearance]}>
        <LoadingState label={tc("loading")} />
      </View>
    );
  } else if (
    results.data.artist === null &&
    results.data.songs.length === 0 &&
    results.data.albums.length === 0
  ) {
    body = (
      <View style={[styles.state, clearance]}>
        <EmptyState icon="search" message={t("empty", { query: active })} />
      </View>
    );
  } else {
    const { artist, songs, albums } = results.data;
    const playSong = (tapped: number) => {
      const queue = toQueue(songs, tapped, (song) =>
        unavailable.has(song.track_id) ? null : toPlayable(song),
      );
      if (queue !== null) {
        void playback.playList(queue.tracks, queue.index, {
          kind: "search",
          id: active,
          name: active,
        });
      }
    };
    body = (
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.sections, clearance]}
      >
        {artist !== null ? (
          <MediaRow
            testID="search-artist"
            size="large"
            shape="round"
            images={artist.image !== null ? [artist.image] : []}
            title={artist.name}
            subtitle={t("artist")}
            onPress={() => {
              router.push({ pathname: "/artist/[id]", params: { id: artist.id } });
            }}
          />
        ) : null}
        {songs.length > 0 ? (
          <RowSection title={t("songs")} testID="search-songs">
            {songs.map((song, index) => {
              const available = !unavailable.has(song.track_id);
              return (
                <MediaRow
                  key={song.track_id}
                  shape="square"
                  images={song.image !== null ? [song.image] : []}
                  title={song.title}
                  subtitle={songMeta(song)}
                  nowPlaying={nowPlaying.of(song.track_id)}
                  reduceMotion={nowPlaying.reduceMotion}
                  available={available}
                  unavailableLabel={t("trackUnavailable", { title: song.title })}
                  onPress={
                    available
                      ? () => {
                          playSong(index);
                        }
                      : undefined
                  }
                  trailing={available ? <TrackMenuButton track={toPlayable(song)} /> : undefined}
                />
              );
            })}
          </RowSection>
        ) : null}
        {albums.length > 0 ? (
          <Carousel testID="search-albums" title={t("albums")} items={albums.map(toAlbumItem)} />
        ) : null}
      </ScrollView>
    );
  }

  const mutationFailed =
    trimmed === "" && (add.isError || remove.isError || clear.isError) ? (
      <View style={styles.failure}>
        <ErrorText
          message={tc("error.generic")}
          attempt={Math.max(add.submittedAt, remove.submittedAt, clear.submittedAt)}
        />
      </View>
    ) : null;

  return (
    <TrackMenuHost
      onOpenArtist={(artistId) => {
        router.push({ pathname: "/artist/[id]", params: { id: artistId } });
      }}
      onOpenAlbum={(albumId) => {
        router.push({ pathname: "/album/[id]", params: { id: albumId } });
      }}
      bottomInset={tabBarClearance}
    >
      <SafeAreaView testID="search" edges={["top"]} style={styles.screen}>
        <View style={styles.header}>
          <Text variant="title">{t("title")}</Text>
          <AccountButton />
        </View>
        <View style={styles.bar}>
          <SearchBar
            value={text}
            onChangeText={setText}
            placeholder={t("placeholder")}
            accessibilityLabel={t("title")}
            clearLabel={t("clear")}
            onSubmit={() => {
              if (trimmed !== "") add.mutate(trimmed);
            }}
          />
        </View>
        {mutationFailed}
        {body}
      </SafeAreaView>
    </TrackMenuHost>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface.base },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: layout.gutter,
    paddingVertical: spacing.sm,
  },
  bar: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  failure: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  state: { flex: 1 },
  recoverAction: { alignItems: "center", paddingVertical: spacing.sm },
  sections: { gap: spacing.xl },
});
