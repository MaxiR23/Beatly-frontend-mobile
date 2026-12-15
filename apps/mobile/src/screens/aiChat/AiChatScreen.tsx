// INFO: the AI chat, full screen: a header (close arrow, the AI's mark and "Early Beta"), the song as context (the one now playing when one is loaded, or the one the track menu opened it about, with its bars only while it is the loaded one), a list that sits at the bottom with its empty state (a heading, a subheading and four labelled suggestions, the set of a song or the general one, entering like the detail cascade) or the conversation (each new message entering the same way; the AI's text drawn as plain text, never as links, markup or a selectable run), the typing indicator while an answer is on its way, and the message field with its line under it. A failed answer is an AI message, with its retry when the message can be sent again. The conversation is stored on the phone and continued on the next opening (core.aiHistory): while it is read the list draws the loading state and the field is disabled, a failed read is an AI message with its retry (the field stays usable: a send then starts a new conversation), and the header button starts a new conversation (disabled with no messages and while an answer is on its way; the previous one stays stored). A playlist reply is resolved first and then draws, by its resolution, the result card with its cover, Play and Save, an AI message when none of its songs was found, one when the request was rate limited, or the could not answer message with a retry that resolves again without asking the AI; a card whose vote is stored draws its thanks. Closing (the arrow or the Android back) after at least one AI answer asks the session feedback sheet first, at most once a local day, and closes when it is done; with no answer, or already asked today, it closes at once.
import { AI_MAX_MESSAGE_CHARS, type AiTrackContext, type PlayableTrack } from "@beatly/core";
import { border, color, layout, radius, spacing } from "@beatly/ui";
import {
  Cascade,
  ChatBubble,
  Cover,
  GradientFill,
  Icon,
  IconButton,
  Link,
  LoadingState,
  MessageField,
  NowPlayingBars,
  SuggestionRow,
  Text,
  TypingDots,
} from "@beatly/ui/native";
import { useEffect, useRef, useState } from "react";
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from "react-native";

import { useT } from "../../adapters/i18n.ts";
import { useAiChatSession, type ChatEntry } from "../../queries/useAiChat.ts";
import { useWindowInsets } from "../../providers/WindowInsetsProvider.tsx";
import { usePlayback } from "../player/usePlayback.ts";
import { useReduceMotion } from "../player/useReduceMotion.ts";
import { useSessionFeedbackDue } from "../../queries/useAiFeedback.ts";
import { AiPlaylistEntry, type AiPlaylistHref } from "./AiPlaylistEntry.tsx";
import { SessionFeedbackSheet } from "./SessionFeedbackSheet.tsx";
import { generalSuggestions, songSuggestions } from "./suggestions.ts";

interface AiChatScreenProps {
  // The song the chat was opened about (from the track menu), fixed for the session; null follows what is playing.
  track?: PlayableTrack | null;
  onRequestClose: () => void;
  // Opens a playlist card's screen; the host closes the chat and navigates. The session feedback sheet is not asked: the user asked to go somewhere.
  onOpenPlaylist: (href: AiPlaylistHref) => void;
}

export function AiChatScreen({
  track: fixed = null,
  onRequestClose: close,
  onOpenPlaylist,
}: AiChatScreenProps) {
  const t = useT("aiChat");
  const tc = useT("common");
  const insets = useWindowInsets();
  const reduceMotion = useReduceMotion();
  const playing = usePlayback((state) => state.current);
  const track = fixed ?? playing;
  // The bars follow playback only when the card's song is the one loaded.
  const showBars = fixed === null || playing?.trackId === fixed.trackId;
  const status = usePlayback((state) => state.status);
  const [text, setText] = useState("");
  const list = useRef<ScrollViewInstance>(null);

  const artist = track?.artists.map((a) => a.name).join(", ") ?? "";
  const context: AiTrackContext | null =
    track === null ? null : { title: track.title, artist, album: track.album };
  const session = useAiChatSession(context);
  const feedback = useSessionFeedbackDue();
  const [sheetOpen, setSheetOpen] = useState(false);
  const withSong = track !== null;
  const suggestions = withSong ? songSuggestions : generalSuggestions;
  const empty = session.load === "ready" && session.entries.length === 0 && !session.pending;

  // This opening's last playlist that resolved to songs: its amounts go with the session feedback (a stored one of a past opening does not).
  const lastResolved = session.entries.findLast(
    (entry) =>
      entry.id >= session.openedAt &&
      entry.role === "ai" &&
      entry.kind === "playlist" &&
      entry.resolution.state === "resolved",
  );
  const amounts =
    lastResolved?.role === "ai" &&
    lastResolved.kind === "playlist" &&
    lastResolved.resolution.state === "resolved"
      ? { requested: lastResolved.reply.tracks.length, found: lastResolved.resolution.found.length }
      : null;

  // Closes at once, unless the AI answered and the sheet was not asked today: then the sheet comes first and the chat closes when it is done.
  const onRequestClose = () => {
    if (sheetOpen) return;
    if (!session.hadReply) {
      close();
      return;
    }
    void feedback.isDue().then((due) => {
      if (!due) {
        close();
        return;
      }
      feedback.markShown();
      setSheetOpen(true);
    });
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onRequestClose();
      return true;
    });
    return () => {
      subscription.remove();
    };
  }, [onRequestClose]);

  const send = (message: string) => {
    session.send(message);
    setText("");
  };

  const draw = (entry: ChatEntry) => {
    if (entry.role === "user") {
      return (
        <ChatBubble role="user">
          <Text tone="inverse">{entry.text}</Text>
        </ChatBubble>
      );
    }
    switch (entry.kind) {
      case "answer":
        return (
          <ChatBubble role="ai">
            <Text>{entry.reply.text}</Text>
          </ChatBubble>
        );
      case "playlist":
        return (
          <AiPlaylistEntry
            entry={entry}
            onOpen={onOpenPlaylist}
            onResolveAgain={() => {
              void session.resolveAgain(entry.id);
            }}
            onVote={(value) => {
              session.vote(entry.id, value);
            }}
          />
        );
      case "refusal":
        return (
          <ChatBubble role="ai">
            <Text>{t("refusal")}</Text>
          </ChatBubble>
        );
      case "key_rejected":
        return (
          <ChatBubble role="ai">
            <Text>{t("keyRejected")}</Text>
          </ChatBubble>
        );
      case "invalid":
      case "unanswered":
        return (
          <ChatBubble role="ai">
            <View style={styles.retry}>
              <Text>{t(entry.kind)}</Text>
              <Text>
                <Link
                  label={tc("retry")}
                  onPress={() => {
                    session.retry(entry.forId);
                  }}
                />
              </Text>
            </View>
          </ChatBubble>
        );
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      testID="ai-chat"
    >
      <View style={styles.header}>
        <IconButton icon="chevronDown" accessibilityLabel={t("close")} onPress={onRequestClose} />
        <View style={styles.title}>
          <View style={styles.mark}>
            <GradientFill direction="diagonal" colors={color.ai.badge} />
            <Icon name="sparkles" size="sm" />
          </View>
          <Text variant="subtitle">{t("title")}</Text>
        </View>
        <IconButton
          icon="plus"
          accessibilityLabel={t("newConversation")}
          disabled={!session.canStartNew}
          onPress={() => {
            void session.startNew();
          }}
        />
      </View>

      {track !== null ? (
        <View style={styles.context} testID="ai-chat-now-playing">
          <Cover
            images={track.image === null ? [] : [track.image]}
            shape="square"
            size={layout.rowCover}
          />
          <View style={styles.contextText}>
            <Text variant="meta" tone="secondary">
              {t(fixed === null ? "nowPlaying" : "aboutThisSong")}
            </Text>
            <Text variant="rowTitle" numberOfLines={1}>
              {t("nowPlayingLine", { title: track.title, artist })}
            </Text>
          </View>
          {showBars ? (
            <NowPlayingBars
              state={status === "playing" ? "playing" : "paused"}
              reduceMotion={reduceMotion}
              tone="ai"
            />
          ) : null}
        </View>
      ) : null}

      <ScrollView
        ref={list}
        style={styles.fill}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          list.current?.scrollToEnd({ animated: !reduceMotion });
        }}
        testID="ai-chat-list"
      >
        {session.load === "loading" ? (
          <LoadingState label={tc("loading")} />
        ) : empty ? (
          <Cascade reduceMotion={reduceMotion}>
            <View style={styles.intro}>
              <Text variant="display" align="center">
                {t(withSong ? "song.heading" : "general.heading")}
              </Text>
              <Text tone="secondary" align="center">
                {t(
                  withSong
                    ? fixed === null
                      ? "song.subheading"
                      : "song.subheadingMenu"
                    : "general.subheading",
                )}
              </Text>
            </View>
            <View style={styles.suggestions}>
              {suggestions.map((suggestion) => (
                <SuggestionRow
                  key={`${suggestion.tag}-${suggestion.label}`}
                  tag={t(suggestion.tag)}
                  label={t(suggestion.label)}
                  onPress={() => {
                    send(t(suggestion.label));
                  }}
                />
              ))}
            </View>
          </Cascade>
        ) : (
          <>
            {session.load === "failed" ? (
              <ChatBubble role="ai">
                <View style={styles.retry}>
                  <Text>{t("historyUnavailable")}</Text>
                  <Text>
                    <Link label={tc("retry")} onPress={session.reload} />
                  </Text>
                </View>
              </ChatBubble>
            ) : null}
            {session.entries.map((entry) => (
              <Cascade key={entry.id} reduceMotion={reduceMotion}>
                {draw(entry)}
              </Cascade>
            ))}
          </>
        )}
        {session.pending ? <TypingDots label={t("typing")} reduceMotion={reduceMotion} /> : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.sm }]}>
        <MessageField
          label={t("fieldLabel")}
          sendLabel={t("send")}
          placeholder={t(withSong ? "placeholder.song" : "placeholder.general")}
          value={text}
          onChangeText={setText}
          onSend={() => {
            send(text);
          }}
          maxLength={AI_MAX_MESSAGE_CHARS}
          disabled={session.pending || session.load === "loading"}
        />
        <Text variant="meta" tone="secondary" align="center">
          {t("musicOnly")}
        </Text>
      </View>

      {session.lastOrigin !== null ? (
        <SessionFeedbackSheet
          visible={sheetOpen}
          onClose={() => {
            setSheetOpen(false);
          }}
          onClosed={close}
          origin={session.lastOrigin}
          amounts={amounts}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface.base },
  fill: { flex: 1 },
  header: {
    height: layout.controlHeight,
    paddingHorizontal: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
  },
  title: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  mark: {
    width: layout.aiMark,
    height: layout.aiMark,
    borderRadius: radius.sm,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  context: {
    marginHorizontal: layout.gutter,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: color.surface.card,
    flexDirection: "row",
    alignItems: "center",
    gap: layout.gap,
  },
  contextText: { flex: 1, gap: spacing.xxs },
  listContent: {
    flexGrow: 1,
    justifyContent: "flex-end",
    gap: spacing.md,
    padding: layout.gutter,
  },
  intro: { gap: spacing.sm, paddingBottom: spacing.sm },
  suggestions: { gap: spacing.sm },
  retry: { gap: spacing.xs },
  footer: {
    paddingTop: spacing.md,
    paddingHorizontal: layout.gutter,
    gap: spacing.sm,
    borderTopWidth: border.width,
    borderTopColor: color.overlay.subtle,
  },
});
