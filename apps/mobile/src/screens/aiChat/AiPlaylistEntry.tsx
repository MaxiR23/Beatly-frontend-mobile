// INFO: one AI playlist reply of the chat, by how its songs resolved: found at least one (the result card: the family cover entering on its first mount, the title, "Beatly · N songs" with N the songs found, Play, which plays the found songs under an unsaved "ai" source, and Save, which creates the playlist once and then reads Saved, a failed save drawing the generic error with Save again; the card's footer is the feedback line), found none (an expected empty, a plain AI message with no card and no retry), rate limited (a plain message and no retry, because a retry would spend the user's quota and fail for up to an hour), or failed (the could not answer message with its retry, which resolves the same tracks again). Each entry holds its own save mutation, so each card has its own pending, saved and error.
import { AiCover, AiPlaylistCard, ChatBubble, ErrorText, Link, Text } from "@beatly/ui/native";
import { layout, spacing } from "@beatly/ui";
import { StyleSheet, View } from "react-native";

import { useT } from "../../adapters/i18n.ts";
import type { ChatEntry } from "../../queries/useAiChat.ts";
import { useSaveAiPlaylist } from "../../queries/usePlaylists.ts";
import { PlaylistFeedback } from "./PlaylistFeedback.tsx";
import { playableOf } from "../player/queue.ts";
import { usePlaybackActions } from "../player/usePlayback.ts";
import { useReduceMotion } from "../player/useReduceMotion.ts";

type PlaylistEntry = Extract<ChatEntry, { kind: "playlist" }>;

interface AiPlaylistEntryProps {
  entry: PlaylistEntry;
  sessionStartedAt: number;
  onResolveAgain: () => void;
}

export function AiPlaylistEntry({ entry, sessionStartedAt, onResolveAgain }: AiPlaylistEntryProps) {
  const t = useT("aiChat");
  const tc = useT("common");
  const reduceMotion = useReduceMotion();
  const playback = usePlaybackActions();
  const save = useSaveAiPlaylist();
  const { reply, resolution } = entry;

  if (resolution.state === "rate_limited") {
    return (
      <ChatBubble role="ai">
        <Text>{t("playlist.rateLimited")}</Text>
      </ChatBubble>
    );
  }
  if (resolution.state === "failed") {
    return (
      <ChatBubble role="ai">
        <View style={styles.retry}>
          <Text>{t("unanswered")}</Text>
          <Text>
            <Link label={tc("retry")} onPress={onResolveAgain} />
          </Text>
        </View>
      </ChatBubble>
    );
  }
  const { found } = resolution;
  if (found.length === 0) {
    return (
      <ChatBubble role="ai">
        <Text>{t("playlist.none")}</Text>
      </ChatBubble>
    );
  }

  return (
    <AiPlaylistCard
      testID="ai-playlist-card"
      intro={t("playlist.intro")}
      cover={
        <AiCover
          family={reply.cover.family}
          hue={reply.cover.hue}
          title={reply.title}
          mark={tc("brand")}
          size={layout.aiResultCover}
          animate
          reduceMotion={reduceMotion}
        />
      }
      title={reply.title}
      meta={t("playlist.meta", { count: found.length })}
      playLabel={t("playlist.play")}
      onPlay={() => {
        void playback.playList(found.map(playableOf), 0, {
          kind: "ai",
          id: `ai-${String(sessionStartedAt)}-${String(entry.id)}`,
          name: reply.title,
        });
      }}
      saveLabel={t("playlist.save")}
      onSave={() => {
        save.mutate({ title: reply.title, cover: reply.cover, songs: found });
      }}
      saving={save.isPending}
      saved={save.isSuccess}
      savedLabel={t("playlist.saved")}
      footer={
        <PlaylistFeedback
          origin={entry.origin}
          tracksRequested={reply.tracks.length}
          tracksFound={found.length}
          savedPlaylistId={save.data?.id ?? null}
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
