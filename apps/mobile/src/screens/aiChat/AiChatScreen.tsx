// INFO: the AI chat, full screen: a header (the close arrow in a left slot, the AI's mark and "Early Beta" centered, and a right slot of the same width that holds the history clock and the "+" button, so the title never moves), the song as context (the one now playing when one is loaded, or the one the track menu opened it about, with its bars only while it is the loaded one), a list that sits at the bottom with its empty state (a heading, a subheading and four labelled suggestions, the set of a song or the general one, entering like the detail cascade) or the conversation, the AI's working line while an answer is on its way, and the message field (tone ai) with its line under it. The composer rides the keyboard (KeyboardStickyView, ADR 040): with the keyboard open the field sits spacing.sm above it with the hint hidden and no bottom inset under it, and the hint is back at once, with no fade, when the keyboard starts to close; the list lifts its content with the keyboard (KeyboardChatScrollView) so the last message stays visible; a layout.listEdgeFade fade from color.surface.base covers the list's top edge, under the now playing card or the header, and takes no touches. The user's messages are bubbles on color.surface.bubble; the AI's text is plain text on the background with no bubble (never links, markup or a selectable run), and every AI message (a refusal, a failure, the history message) is plain text too. What is new in this opening (an entry whose id is the opening's first id or later) enters: the user's bubble grows (Crece), the AI's answer fades in word by word, and the other new AI entries and the empty state enter like the detail cascade; what was read back from the stored conversation never plays the words, Crece or the halo and keeps entering like the cascade. The working line has the phrases of the task: the question's, or the playlist's when the suggestion asked for a playlist or the reply is being resolved (a retry that resolves again too), and it is keyed so a new task starts its phrases again. The send button plays Despega, and the text leaves the field before the bubble grows. A failed answer is an AI message, with its retry when the message can be sent again. The conversation is stored on the phone and continued on the next opening (core.aiHistory): while it is read the list draws the loading state and the field is disabled, a failed read is an AI message with its retry (the field stays usable: a send then starts a new conversation), and the "+" button makes the conversation leave (fade and rise) and then starts a new one, the empty state entering after it (disabled with no messages and while an answer is on its way; the previous one stays stored; the field is disabled while it leaves). A playlist reply is resolved first and then draws, by its resolution, the result card with its cover, Play and Save (its halo plays once with the cover's first entrance), an AI message when none of its songs was found, one when the request was rate limited, or the could not answer message with a retry that resolves again without asking the AI; a card whose vote is stored draws its thanks. The clock opens the history: the Recientes sheet (the four most recently updated conversations and "Ver todas"), and Conversaciones, which slides in from the right inside the chat (grouped, with the open one marked, an options button per row, long press for the selection and its bar), the options (the system menu on iOS, a sheet on Android: pin, rename, delete), the rename sheet and the delete with its 4 second undo snackbar; choosing a conversation closes what lists it and then shows that conversation, entering like a read-back one, and sending continues it; deleting the open one leaves the chat empty. The Android back leaves the selection, then Conversaciones, then closes the chat (an open sheet takes it first). Closing (the arrow or the Android back) after at least one AI answer asks the session feedback sheet first, at most once a local day, and closes when it is done; with no answer, or already asked today, it closes at once.
import { AI_MAX_MESSAGE_CHARS, type AiTrackContext, type PlayableTrack } from "@beatly/core";
import { border, color, layout, motion, radius, spacing } from "@beatly/ui";
import {
  AiMark,
  AiWorking,
  Cascade,
  ChatBubble,
  Cover,
  GradientFill,
  IconButton,
  LeaveUp,
  Link,
  LoadingState,
  MessageField,
  NowPlayingBars,
  Notice,
  SlidePanel,
  Snackbar,
  SuggestionRow,
  Text,
  WordReveal,
} from "@beatly/ui/native";
import { useEffect, useRef, useState } from "react";
import { BackHandler, StyleSheet, View } from "react-native";

import type { AiConversationListItem } from "@beatly/core";
import { useT } from "../../adapters/i18n.ts";
import {
  KeyboardChatScrollView,
  KeyboardStickyView,
  useKeyboardOpen,
  type KeyboardChatScrollViewRef,
} from "../../adapters/keyboard.ts";
import { useAiChatSession, type ChatEntry } from "../../queries/useAiChat.ts";
import { useWindowInsets } from "../../providers/WindowInsetsProvider.tsx";
import { usePlayback } from "../player/usePlayback.ts";
import { useReduceMotion } from "../player/useReduceMotion.ts";
import { useSessionFeedbackDue } from "../../queries/useAiFeedback.ts";
import { AiPlaylistEntry, type AiPlaylistHref } from "./AiPlaylistEntry.tsx";
import { ConversationOptionsSheet } from "./ConversationOptionsSheet.tsx";
import type { ConversationOptionKey } from "./conversationOptions.ts";
import { ConversationsScreen } from "./ConversationsScreen.tsx";
import { RecentsSheet } from "./RecentsSheet.tsx";
import { RenameSheet } from "./RenameSheet.tsx";
import { useConversationHistory } from "./useConversationHistory.ts";
import { SessionFeedbackSheet } from "./SessionFeedbackSheet.tsx";
import { generalSuggestions, songSuggestions } from "./suggestions.ts";
import { workingPhrases, type WorkingTask } from "./workingPhrases.ts";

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
  const [task, setTask] = useState<WorkingTask>("question");
  const [leaving, setLeaving] = useState(false);
  const list = useRef<KeyboardChatScrollViewRef>(null);
  const keyboardOpen = useKeyboardOpen();
  // The height from the field's bottom to the composer's bottom (the hint's zone), measured once; with the keyboard open the composer stops this much short of it, so the field sits spacing.sm above the keyboard.
  const [below, setBelow] = useState(0);
  const lift = Math.max(0, below - spacing.sm);

  const artist = track?.artists.map((a) => a.name).join(", ") ?? "";
  const context: AiTrackContext | null =
    track === null ? null : { title: track.title, artist, album: track.album };
  const session = useAiChatSession(context);
  const history = useConversationHistory(session);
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

  // The back handler is registered once and calls the latest one, so it never reads stale state: selection mode, then Conversaciones, then the chat.
  const latestBack = useRef<() => void>(close);
  useEffect(() => {
    latestBack.current = () => {
      if (!history.back()) onRequestClose();
    };
  });
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      latestBack.current();
      return true;
    });
    return () => {
      subscription.remove();
    };
  }, []);

  // A choice in a conversation's options (the system menu or the sheet).
  const choose = (key: ConversationOptionKey, item: AiConversationListItem) => {
    if (key === "rename") {
      history.showRename(item);
      return;
    }
    history.sheet.hide();
    if (key === "delete") history.remove([item.id]);
    else history.setPinned([item.id], key === "pin");
  };
  const shown = history.sheet.current;

  const send = (message: string, kind: WorkingTask) => {
    setTask(kind);
    session.send(message);
    setText("");
  };

  // New in this opening: it enters; what was read back from the stored conversation does not.
  const isNew = (entry: ChatEntry) => entry.id >= session.openedAt;
  const working = session.resolving ? "playlist" : task;

  const draw = (entry: ChatEntry) => {
    if (entry.role === "user") {
      return (
        <ChatBubble enter={isNew(entry)} reduceMotion={reduceMotion}>
          <Text>{entry.text}</Text>
        </ChatBubble>
      );
    }
    switch (entry.kind) {
      case "answer":
        return (
          <WordReveal text={entry.reply.text} animate={isNew(entry)} reduceMotion={reduceMotion} />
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
        return <Text>{t("refusal")}</Text>;
      case "key_rejected":
        return <Text>{t("keyRejected")}</Text>;
      case "invalid":
      case "unanswered":
        return (
          <View style={styles.retry}>
            <Text>{t(entry.kind)}</Text>
            <Text>
              <Link
                label={tc("retry")}
                onPress={() => {
                  setTask("question");
                  session.retry(entry.forId);
                }}
              />
            </Text>
          </View>
        );
    }
  };

  // A new user bubble and a new answer enter by themselves; history and the other new entries keep the cascade.
  const drawEntry = (entry: ChatEntry) =>
    isNew(entry) && (entry.role === "user" || entry.kind === "answer") ? (
      <View key={entry.id}>{draw(entry)}</View>
    ) : (
      <Cascade key={entry.id} reduceMotion={reduceMotion}>
        {draw(entry)}
      </Cascade>
    );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]} testID="ai-chat">
      <View style={styles.header}>
        <View style={styles.side}>
          <IconButton icon="chevronDown" accessibilityLabel={t("close")} onPress={onRequestClose} />
        </View>
        <View style={styles.title}>
          <AiMark />
          <Text variant="subtitle">{t("title")}</Text>
        </View>
        <View style={[styles.side, styles.actions]} testID="ai-chat-header-actions">
          <IconButton
            icon="clock"
            accessibilityLabel={t("history.open")}
            disabled={leaving}
            onPress={history.openRecents}
          />
          <IconButton
            icon="plus"
            accessibilityLabel={t("newConversation")}
            disabled={!session.canStartNew}
            onPress={() => {
              if (!leaving) setLeaving(true);
            }}
          />
        </View>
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

      <View style={styles.fill} testID="ai-chat-list-area">
        <KeyboardChatScrollView
          ref={list}
          offset={lift}
          keyboardLiftBehavior="always"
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
                      send(
                        t(suggestion.label),
                        suggestion.tag === "tags.playlist" ? "playlist" : "question",
                      );
                    }}
                  />
                ))}
              </View>
            </Cascade>
          ) : (
            <LeaveUp
              key={session.opening}
              leaving={leaving}
              reduceMotion={reduceMotion}
              style={styles.conversation}
              onLeft={() => {
                void session.startNew().then(() => {
                  setLeaving(false);
                });
              }}
            >
              {session.load === "failed" ? (
                <View style={styles.retry}>
                  <Text>{t("historyUnavailable")}</Text>
                  <Text>
                    <Link label={tc("retry")} onPress={session.reload} />
                  </Text>
                </View>
              ) : null}
              {session.entries.map(drawEntry)}
              {session.pending ? (
                <AiWorking
                  key={working}
                  phrases={workingPhrases[working].map((key) => t(key))}
                  reduceMotion={reduceMotion}
                />
              ) : null}
            </LeaveUp>
          )}
        </KeyboardChatScrollView>
        <View pointerEvents="none" style={styles.topFade} testID="ai-chat-top-fade">
          <GradientFill direction="vertical" colors={[color.surface.base, color.overlay.clear]} />
        </View>
      </View>

      <KeyboardStickyView offset={{ closed: 0, opened: lift }} testID="ai-chat-composer">
        <View style={styles.footer}>
          <MessageField
            label={t("fieldLabel")}
            sendLabel={t("send")}
            placeholder={t(withSong ? "placeholder.song" : "placeholder.general")}
            value={text}
            onChangeText={setText}
            onSend={() => {
              send(text, "question");
            }}
            maxLength={AI_MAX_MESSAGE_CHARS}
            disabled={session.pending || session.load === "loading" || leaving}
            tone="ai"
            reduceMotion={reduceMotion}
          />
          <View
            testID="ai-chat-composer-below"
            style={[styles.below, { paddingBottom: insets.bottom + spacing.sm }]}
            onLayout={(event) => {
              setBelow(event.nativeEvent.layout.height);
            }}
          >
            <View
              testID="ai-chat-hint"
              style={{ opacity: keyboardOpen ? 0 : 1 }}
              accessibilityElementsHidden={keyboardOpen}
              importantForAccessibility={keyboardOpen ? "no-hide-descendants" : "auto"}
            >
              <Text variant="meta" tone="secondary" align="center">
                {t("musicOnly")}
              </Text>
            </View>
          </View>
        </View>
      </KeyboardStickyView>

      {shown?.sheet === "recents" ? (
        <RecentsSheet
          visible={history.sheet.visible}
          currentId={session.currentId}
          pendingIds={history.hiddenIds}
          onClose={history.sheet.hide}
          onClosed={history.sheetClosed}
          onPick={(id) => {
            history.pick(id, "sheet");
          }}
          onSeeAll={history.seeAll}
        />
      ) : null}
      {shown?.sheet === "options" ? (
        <ConversationOptionsSheet
          visible={history.sheet.visible}
          item={shown.item}
          onClose={history.sheet.hide}
          onClosed={history.sheetClosed}
          onSelect={choose}
        />
      ) : null}
      {shown?.sheet === "rename" ? (
        <RenameSheet
          key={shown.item.id}
          visible={history.sheet.visible}
          item={shown.item}
          onClose={history.sheet.hide}
          onClosed={history.sheetClosed}
          onSaved={history.renamedDone}
        />
      ) : null}
      {history.listOpen ? (
        <SlidePanel
          open={history.listShown}
          reduceMotion={reduceMotion}
          onClosed={history.listClosed}
        >
          <ConversationsScreen
            currentId={session.currentId}
            pendingIds={history.hiddenIds}
            selection={history.selection}
            flashes={history.flashes}
            onBack={history.closeList}
            onPick={(id) => {
              history.pick(id, "list");
            }}
            onStartSelection={history.startSelection}
            onToggleSelection={history.toggleSelection}
            onEndSelection={history.endSelection}
            onOption={choose}
            onOpenOptions={history.showOptions}
            onSetPinned={history.setPinned}
            onRemove={history.remove}
          />
        </SlidePanel>
      ) : null}
      {history.undo !== null || history.notice ? (
        <View
          pointerEvents="box-none"
          style={[styles.floating, { bottom: insets.bottom + spacing.xl }]}
        >
          {history.undo !== null ? (
            <Snackbar
              key={history.undo.batch}
              message={t("history.deleted", { count: history.undo.ids.length })}
              action={{ label: t("history.undo"), onPress: history.undoDelete }}
              duration={motion.aiHistory.undo}
              reduceMotion={reduceMotion}
            />
          ) : null}
          {history.notice ? <Notice tone="error" floating message={tc("error.generic")} /> : null}
        </View>
      ) : null}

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
    </View>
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
  side: { width: 2 * layout.controlHeight, flexDirection: "row" },
  actions: { justifyContent: "flex-end" },
  title: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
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
  conversation: { gap: spacing.md },
  floating: { position: "absolute", start: spacing.md, end: spacing.md, gap: spacing.sm },
  intro: { gap: spacing.sm, paddingBottom: spacing.sm },
  suggestions: { gap: spacing.sm },
  retry: { gap: spacing.xs },
  topFade: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: layout.listEdgeFade,
    overflow: "hidden",
  },
  below: { paddingTop: spacing.sm },
  footer: {
    paddingTop: spacing.md,
    paddingHorizontal: layout.gutter,
    backgroundColor: color.surface.base,
    borderTopWidth: border.width,
    borderTopColor: color.overlay.subtle,
  },
});
