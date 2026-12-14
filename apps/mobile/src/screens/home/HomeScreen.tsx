// INFO: the home tab: the account avatar and sheet, the recently played, new releases and own playlists shelves, and the recommendation sections between them with their skeletons and their inline error with retry.
import { profileName, type PlaylistListItem, type RecentEntity } from "@beatly/core";
import { color, layout, spacing } from "@beatly/ui";
import {
  Carousel,
  CarouselSkeleton,
  EmptyState,
  LoadingState,
  type CarouselItem,
} from "@beatly/ui/native";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useT } from "../../adapters/i18n.ts";
import { queryFailure } from "../../queries/failureCause.ts";
import { usePlaylists } from "../../queries/usePlaylists.ts";
import { useProfile } from "../../queries/useProfile.ts";
import { useRecents } from "../../queries/useRecents.ts";
import { useRecommendations } from "../../queries/useRecommendations.ts";
import { AccountButton } from "../account/AccountButton.tsx";
import { FailureState } from "../failure/FailureState.tsx";
import { useTabBarClearance } from "../player/useTabBarClearance.ts";
import { NewReleasesSection } from "./NewReleasesSection.tsx";
import { RecommendationSection, type RecommendationSlot } from "./RecommendationSection.tsx";

export function HomeScreen() {
  const t = useT("home");
  const tc = useT("common");
  const tp = useT("playlist");
  const router = useRouter();
  const tabBarClearance = useTabBarClearance();
  const recents = useRecents();
  const playlists = usePlaylists();
  const recommendations = useRecommendations();
  const profile = useProfile();
  const owner = profile.data ? profileName(profile.data) : null;

  const openAlbum = (id: string) => {
    router.push({ pathname: "/album/[id]", params: { id } });
  };

  const recentLine = (recent: RecentEntity) => {
    if (recent.entity_type === "artist") return t("kind.artist");
    const kind = t(recent.entity_type === "album" ? "kind.album" : "kind.playlist");
    const subtitle = recent.metadata.subtitle;
    return subtitle ? t("meta", { kind, owner: subtitle }) : kind;
  };

  const toRecentItem = (recent: RecentEntity): CarouselItem => {
    const kind = recent.metadata.kind;
    return {
      key: `${recent.entity_type}:${recent.entity_id}`,
      // The liked title is an identifier, not a display string: it follows the language.
      title:
        recent.entity_type === "playlist" && kind === "liked"
          ? tp("liked")
          : (recent.metadata.title ?? undefined),
      subtitle: recentLine(recent),
      images: recent.metadata.image ? [recent.metadata.image] : [],
      shape: recent.entity_type === "artist" ? "round" : "square",
      onPress:
        recent.entity_type === "artist"
          ? () => {
              router.push({ pathname: "/artist/[id]", params: { id: recent.entity_id } });
            }
          : recent.entity_type === "album"
            ? () => {
                openAlbum(recent.entity_id);
              }
            : kind != null
              ? () => {
                  router.push({
                    pathname: "/playlist/[id]",
                    params: { id: recent.entity_id, source: kind },
                  });
                }
              : undefined,
    };
  };

  const toPlaylistItem = (playlist: PlaylistListItem): CarouselItem => ({
    key: playlist.id,
    title: playlist.title,
    // An AI playlist is Beatly's, with its family cover instead of the mosaic.
    subtitle: playlist.source === "ai" ? tc("brand") : (owner ?? undefined),
    images: playlist.mosaic,
    shape: "square",
    ...(playlist.cover !== null
      ? {
          aiCover: {
            family: playlist.cover.family,
            hue: playlist.cover.hue,
            title: playlist.title,
            mark: tc("brand"),
          },
        }
      : {}),
    onPress: () => {
      router.push({ pathname: "/playlist/[id]", params: { id: playlist.id, source: "user" } });
    },
  });

  const recommendationsEmpty =
    recommendations.isSuccess &&
    recommendations.data.albums_for_you.length === 0 &&
    recommendations.data.seed_sections.length === 0 &&
    recommendations.data.recommended_albums.length === 0 &&
    recommendations.data.recommended_artists.length === 0;

  const recommendationSlot = (slot: RecommendationSlot, first: boolean) => {
    const failure = queryFailure(recommendations);
    if (failure !== null) {
      return first ? (
        <View testID="recommendations-error">
          <FailureState cause={failure} onRetry={() => void recommendations.refetch()} />
        </View>
      ) : null;
    }
    if (!recommendations.isSuccess) {
      return <CarouselSkeleton label={first ? tc("loading") : undefined} />;
    }
    return <RecommendationSection slot={slot} data={recommendations.data} />;
  };

  const clearance = { paddingBottom: tabBarClearance };

  const failure = queryFailure(recents, playlists);

  let body;
  if (failure !== null) {
    body = (
      <View style={[styles.state, clearance]}>
        <FailureState
          cause={failure}
          onRetry={() => {
            if (recents.isError) void recents.refetch();
            if (playlists.isError) void playlists.refetch();
          }}
        />
      </View>
    );
  } else if (!recents.isSuccess || !playlists.isSuccess) {
    body = (
      <View style={[styles.state, clearance]}>
        <LoadingState label={tc("loading")} />
      </View>
    );
  } else if (recents.data.length === 0 && playlists.data.length === 0 && recommendationsEmpty) {
    body = (
      <View style={[styles.state, clearance]}>
        <EmptyState icon="music" message={t("empty")} />
      </View>
    );
  } else {
    body = (
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[styles.sections, clearance]}
      >
        {recents.data.length > 0 ? (
          <Carousel testID="recents" title={t("recents")} items={recents.data.map(toRecentItem)} />
        ) : null}
        <NewReleasesSection />
        {recommendationSlot({ kind: "albumsForYou" }, true)}
        {recommendationSlot({ kind: "seed", index: 0 }, false)}
        {recommendationSlot({ kind: "recommendedAlbums" }, false)}
        {recommendationSlot({ kind: "seed", index: 1 }, false)}
        {playlists.data.length > 0 ? (
          <Carousel
            testID="playlists"
            title={t("playlists")}
            items={playlists.data.map(toPlaylistItem)}
            onEndReached={playlists.loadMore}
          />
        ) : null}
        {recommendationSlot({ kind: "seed", index: 2 }, false)}
        {recommendationSlot({ kind: "recommendedArtists" }, false)}
      </ScrollView>
    );
  }

  return (
    <SafeAreaView testID="home" edges={["top"]} style={styles.screen}>
      <View style={styles.header}>
        <AccountButton />
      </View>
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface.base },
  header: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: layout.gutter,
    paddingVertical: spacing.sm,
  },
  state: { flex: 1 },
  sections: { gap: spacing.xl },
});
