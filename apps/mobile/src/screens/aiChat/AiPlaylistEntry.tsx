// INFO: one AI playlist reply of the chat, by how its songs resolved: found at least one (the result card: the family cover entering the first time the card is drawn (a seen state kept per playlist and place, read only once the playlist has found songs, so a card first drawn after Retry still enters and glows once; the card's halo plays with that same first entrance and never again), the title, "Beatly · N songs" with N the songs found, Play, which plays the found songs (the unsaved store's while unsaved, which carry the colors filled in later, and asks for the colors of what it plays, ADR 042) as one source (the unsaved "ai" one, or the saved playlist once saved) the way the playlist screen's button does: it starts when that source is not the playing one, resumes it when paused and does nothing while it plays, so the queue is never restarted, Save, which creates the playlist once and then reads Saved (also across openings: a card read back from the database reads Saved from the store, and Save is then ignored), a failed save drawing the generic error with Save again, and the card itself, which opens the unsaved playlist's screen, or the saved one, except while the save is on its way; the card's footer is the feedback line, or its thanks when the vote is stored), found none (an expected empty, a plain AI message with no card or bubble and no retry), rate limited (a plain message and no retry, because a retry would spend the user's quota and fail for up to an hour), or failed (the could not answer message with its retry, which resolves the same tracks again). Each entry holds its own save mutation, so each card has its own pending, saved and error.
import { AiCover, AiPlaylistCard, ErrorText, Link, Text } from "@beatly/ui/native";
import { layout, spacing } from "@beatly/ui";
import { StyleSheet, View } from "react-native";

import { useT } from "../../adapters/i18n.ts";
import { useCore } from "../../providers/CoreProvider.tsx";
import type { AiPlaylistVote, ChatEntry } from "../../queries/useAiChat.ts";
import { useAiCoverAnimation } from "../../queries/useAiCoverSeen.ts";
import { useSaveAiPlaylist } from "../../queries/usePlaylists.ts";
import { PlaylistFeedback } from "./PlaylistFeedback.tsx";
import { useAiSavedId, useUnsavedAiPlaylist } from "./useUnsavedAiPlaylist.ts";
import { playableOf } from "../player/queue.ts";
import { useListPlayback } from "../player/useNowPlaying.ts";
import { usePlaybackActions } from "../player/usePlayback.ts";
import { useReduceMotion } from "../player/useReduceMotion.ts";

type PlaylistEntry = Extract<ChatEntry, { kind: "playlist" }>;

// Where opening a card leads: the saved playlist by its id once saved, else the unsaved one by its id.
export type AiPlaylistHref =
  | { pathname: "/playlist/[id]"; params: { id: string } }
  | { pathname: "/playlist-ai/[id]"; params: { id: string } };

interface AiPlaylistEntryProps {
  entry: PlaylistEntry;
  onResolveAgain: () => void;
  onVote: (vote: AiPlaylistVote) => void;
  onOpen: (href: AiPlaylistHref) => void;
}

export function AiPlaylistEntry({ entry, onResolveAgain, onVote, onOpen }: AiPlaylistEntryProps) {
  const t = useT("aiChat");
  const tc = useT("common");
  const reduceMotion = useReduceMotion();
  const playback = usePlaybackActions();
  const save = useSaveAiPlaylist();
  const { aiPlaylistColors } = useCore();
  const stored = useUnsavedAiPlaylist(entry.playlistId);
  const { reply, resolution } = entry;
  const hasCard = resolution.state === "resolved" && resolution.found.length > 0;
  const entrance = useAiCoverAnimation(
    hasCard ? { kind: "unsaved", id: entry.playlistId } : null,
    "card",
  );
  // One source for the card and the screen: the unsaved playlist, or the saved one once saved.
  const storeSavedId = useAiSavedId(entry.playlistId);
  const savedId = save.data?.id ?? storeSavedId;
  const source =
    savedId !== null
      ? ({ kind: "playlist", id: savedId, name: reply.title } as const)
      : ({ kind: "ai", id: entry.playlistId, name: reply.title } as const);
  const listState = useListPlayback(source.kind, source.id);

  if (resolution.state === "rate_limited") {
    return <Text>{t("playlist.rateLimited")}</Text>;
  }
  if (resolution.state === "failed") {
    return (
      <View style={styles.retry}>
        <Text>{t("unanswered")}</Text>
        <Text>
          <Link label={tc("retry")} onPress={onResolveAgain} />
        </Text>
      </View>
    );
  }
  const { found } = resolution;
  if (found.length === 0) {
    return <Text>{t("playlist.none")}</Text>;
  }

  // The cover waits for the seen read (a memory read), so it never mounts with the wrong start value.
  if (!entrance.ready) return null;

  // The store's songs while unsaved: the ones that get the colors.
  const songs = stored?.songs ?? found;

  return (
    <AiPlaylistCard
      testID="ai-playlist-card"
      halo={entrance.animate}
      reduceMotion={reduceMotion}
      intro={t("playlist.intro")}
      cover={
        <AiCover
          family={reply.cover.family}
          hue={reply.cover.hue}
          title={reply.title}
          mark={tc("brand")}
          size={layout.aiResultCover}
          animate={entrance.animate}
          onEntered={entrance.entered}
          reduceMotion={reduceMotion}
        />
      }
      title={reply.title}
      meta={t("playlist.meta", { count: found.length })}
      playLabel={t("playlist.play")}
      onPlay={() => {
        if (listState === "idle") {
          void playback.playList(songs.map(playableOf), 0, source);
          aiPlaylistColors.fill(entry.playlistId, songs);
        } else if (listState === "paused") void playback.toggle();
      }}
      onOpen={() => {
        if (save.isPending) return;
        onOpen(
          savedId !== null
            ? { pathname: "/playlist/[id]", params: { id: savedId } }
            : { pathname: "/playlist-ai/[id]", params: { id: entry.playlistId } },
        );
      }}
      saveLabel={t("playlist.save")}
      onSave={() => {
        if (savedId !== null) return;
        save.mutate({
          unsavedId: entry.playlistId,
          input: { title: reply.title, cover: reply.cover, songs: found },
        });
      }}
      saving={save.isPending}
      saved={save.isSuccess || storeSavedId !== null}
      savedLabel={t("playlist.saved")}
      footer={
        <PlaylistFeedback
          origin={entry.origin}
          tracksRequested={reply.tracks.length}
          tracksFound={found.length}
          savedPlaylistId={savedId}
          vote={entry.vote}
          onVote={onVote}
        />
      }
      error={
        save.isError ? (
          <ErrorText message={tc("error.generic")} attempt={save.submittedAt} icon />
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  retry: { gap: spacing.xs },
});
