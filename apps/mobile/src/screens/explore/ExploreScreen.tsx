// INFO: the explore tab: the genres in the order the API sends them, each opening its genre screen.
import { color } from "@beatly/ui";
import { EmptyState, GenreRow, LoadingState, TabHeader, border } from "@beatly/ui/native";
import { useRouter } from "expo-router";
import { FlatList, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useT } from "../../adapters/i18n.ts";
import { useWindowInsets } from "../../providers/WindowInsetsProvider.tsx";
import { queryFailure } from "../../queries/failureCause.ts";
import { useGenres } from "../../queries/useGenres.ts";
import { AccountButton } from "../account/AccountButton.tsx";
import { FailureState } from "../failure/FailureState.tsx";
import { useTabBarClearance } from "../player/useTabBarClearance.ts";

export function ExploreScreen() {
  const t = useT("explore");
  const tc = useT("common");
  const router = useRouter();
  const tabBarClearance = useTabBarClearance();
  const { top: topInset } = useWindowInsets();
  const genres = useGenres();

  const clearance = { paddingBottom: tabBarClearance };

  const failure = queryFailure(genres);

  let body;
  if (failure !== null) {
    body = (
      <View style={[styles.state, clearance]}>
        <FailureState cause={failure} onRetry={() => void genres.refetch()} />
      </View>
    );
  } else if (!genres.isSuccess) {
    body = (
      <View style={[styles.state, clearance]}>
        <LoadingState label={tc("loading")} />
      </View>
    );
  } else if (genres.data.length === 0) {
    body = (
      <View style={[styles.state, clearance]}>
        <EmptyState icon="compass" message={t("empty")} />
      </View>
    );
  } else {
    body = (
      <FlatList
        data={genres.data}
        keyExtractor={(genre) => genre.slug}
        contentContainerStyle={clearance}
        renderItem={({ item }) => (
          <View style={styles.divider}>
            <GenreRow
              slug={item.slug}
              name={item.name}
              onPress={() => {
                router.push({
                  pathname: "/explore/genres/[slug]",
                  params: { slug: item.slug, name: item.name },
                });
              }}
            />
          </View>
        )}
      />
    );
  }

  return (
    <SafeAreaView testID="explore" edges={["top"]} style={styles.screen}>
      <TabHeader topInset={topInset} title={t("title")}>
        <AccountButton />
      </TabHeader>
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface.base },
  state: { flex: 1 },
  divider: { borderBottomWidth: border.hairline, borderBottomColor: color.surface.border },
});
