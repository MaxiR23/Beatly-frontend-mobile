// INFO: one chat session over the AI chat service. The conversation is stored in the local database through core.aiHistory (ADR 039 (i)): on mount the hook reads the newest one and continues it (open(id) reads another one the same way, and the next send continues it; leave(id), for the open conversation being deleted, empties the chat and starts a new conversation as "New conversation" does, and restore(id) reads it again for an undo, only while nothing was sent since; a counter of switches means an answer that lands after the user opened another conversation or left this one is stored in its own reserved place and never drawn in the one now open, the same path as an answer after closing), the question and the place of its answer are stored when the question is sent (the answer's place reads as unanswered until the answer fills it), and the answer is stored in that place whenever it lands, and "New conversation" starts an empty one while the previous stays stored; this hook's state holds what is drawn: the messages, whether an answer is on its way and whether a playlist reply is being resolved, whether the conversation is being read or failed to read (a failed read leaves the chat empty, nothing of the conversation before it stays drawn or in the history sent), and whether the AI has answered at all in this opening and where the last answer came from (the user's request, the AI and the model, for the session feedback). Nothing goes through TanStack Query (a query or a mutation keeps its data and variables in its cache past the screen) and nothing is logged here; a failed write is logged by the service and never blocks the chat. An answer that lands after the chat was closed is still resolved (a playlist) and stored in its place, never drawn, and a late playlist goes to the unsaved store only when its place was still there (a retry, Delete history or sign out remove it). The playlist vote is stored with its message and marked on the drawn entry. A found playlist's title, cover and songs also go to core's store of unsaved AI playlists (ADR 039 (h)), and core is then asked to fill the colors its songs came without (ADR 042). The history sent to the AI holds only the exchanges that got a reply (a playlist reply included, whatever its resolve answered), read back from the database on a reopening; a request that failed is not part of it. A playlist reply is resolved against the Beatly API before it is drawn, and a failed resolve is retried without asking the AI again; the resolve is not a query because its answer is no-store. An outcome of the service is drawn as an AI entry, never its message.
import type {
  AiAskOutcome,
  AiChatMessage,
  AiConversationRef,
  AiHistoryEntry as ChatEntry,
  AiPlaylistOrigin,
  AiPlaylistVote,
  AiReply,
  AiResolution,
  AiTrack,
  AiTrackContext,
  HttpOutcome,
  ResolveTracksResult,
} from "@beatly/core";
import { useEffect, useRef, useState } from "react";

import { useCore } from "../providers/CoreProvider.tsx";

// An entry of the AI: what fills a reserved place.
type AiEntry = Exclude<ChatEntry, { role: "user" }>;

export type PlaylistReply = Extract<AiReply, { type: "playlist" }>;

export type { ChatEntry, AiResolution, AiPlaylistOrigin, AiPlaylistVote };

function resolutionOf(outcome: HttpOutcome<ResolveTracksResult>): AiResolution {
  if (outcome.kind === "success") {
    return { state: "resolved", found: outcome.data.found, notFound: outcome.data.not_found };
  }
  if (outcome.kind === "api_failure" && outcome.reason === "rate_limited") {
    return { state: "rate_limited" };
  }
  return { state: "failed" };
}

function entryFor(
  outcome: Exclude<AiAskOutcome, { kind: "reply" }>,
  id: number,
  forId: number,
): AiEntry {
  switch (outcome.kind) {
    case "invalid":
      return { id, role: "ai", kind: "invalid", forId };
    // No key is the same to the user as a key that no longer works: both go to Settings.
    case "key_rejected":
    case "no_key":
      return { id, role: "ai", kind: "key_rejected", forId };
    case "failed":
    case "storage_failure":
      return { id, role: "ai", kind: "unanswered", forId };
  }
}

export function useAiChatSession(context: AiTrackContext | null) {
  const { aiChat, ai, aiHistory, aiPlaylistColors, aiUnsavedPlaylists } = useCore();
  const [entries, setEntries] = useState<readonly ChatEntry[]>([]);
  const [history, setHistory] = useState<readonly AiChatMessage[]>([]);
  const [pending, setPending] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [hadReply, setHadReply] = useState(false);
  const [lastOrigin, setLastOrigin] = useState<AiPlaylistOrigin | null>(null);
  const [load, setLoad] = useState<"loading" | "failed" | "ready">("loading");
  // The first id of this opening: what the session feedback counts starts here.
  const [openedAt, setOpenedAt] = useState(0);
  const [reads, setReads] = useState(0);
  // The conversation to read: null reads the newest, an id reads that one.
  const [target, setTarget] = useState<number | null>(null);
  // The id of the conversation being continued, null until one is started or read.
  const [currentId, setCurrentId] = useState<number | null>(null);
  // Counts the reads that landed: the screen keys the conversation by it, so an opened one enters again.
  const [opening, setOpening] = useState(0);
  // Set synchronously, so a second send in the same render is ignored; state alone would still read false.
  const inFlight = useRef(false);
  const nextId = useRef(0);
  // True once the chat is closed: an answer that lands after it is stored in its reserved place and never drawn, and no state is set (ADR 039 (j)).
  const unmounted = useRef(false);
  // A call, not a read of the ref, so the type does not narrow it across the awaits.
  const isClosed = () => unmounted.current;
  // Bumped when another conversation is opened or the open one is left: what an answer on its way was asked in is no longer what is drawn.
  const generation = useRef(0);
  // The conversation the user left by deleting it, until something else is sent or opened: its undo reads it again.
  const leftFrom = useRef<number | null>(null);
  // The stored conversation being continued; null until the first message starts one.
  const conversation = useRef<AiConversationRef | null>(null);
  // Part of the id of an unsaved AI playlist when no conversation could be stored, so no two openings share one.
  const [openedTime] = useState(() => Date.now());

  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
    };
  }, []);

  // The stored conversation being continued, and its id for the screen.
  function setConversation(ref: AiConversationRef | null) {
    conversation.current = ref;
    setCurrentId(ref === null ? null : ref.id);
  }

  useEffect(() => {
    let cancelled = false;
    const read = target === null ? aiHistory.last() : aiHistory.open(target);
    void read.then((outcome) => {
      if (cancelled) return;
      if (outcome.kind !== "success") {
        // What was drawn belongs to the conversation that was left: a failed read leaves the chat empty, so a send never continues it.
        setConversation(null);
        nextId.current = 0;
        setOpenedAt(0);
        setEntries([]);
        setHistory([]);
        setLoad("failed");
        return;
      }
      const stored = outcome.data;
      if (stored === null) {
        setConversation(null);
        nextId.current = 0;
        setOpenedAt(0);
        setEntries([]);
        setHistory([]);
      } else {
        setConversation({ id: stored.id, createdAt: stored.createdAt });
        let next = stored.entries.reduce((max, entry) => Math.max(max, entry.id + 1), 0);
        const lastEntry = stored.entries.at(-1);
        // A question with no AI row (a conversation stored before migration 3, or a retry whose reservation failed) draws as an unanswered message with its retry; this entry is drawn only, never stored.
        const drawn: readonly ChatEntry[] =
          lastEntry?.role === "user"
            ? [
                ...stored.entries,
                { id: next++, role: "ai", kind: "unanswered", forId: lastEntry.id },
              ]
            : stored.entries;
        nextId.current = next;
        setOpenedAt(next);
        setEntries(drawn);
        setHistory(stored.history);
      }
      setOpening((current) => current + 1);
      setLoad("ready");
    });
    return () => {
      cancelled = true;
    };
  }, [aiHistory, reads, target]);

  // Reads the stored conversation again after a failed read.
  function reload() {
    setLoad("loading");
    setReads((current) => current + 1);
  }

  // A resolved playlist with at least one song goes to core's store of unsaved AI playlists, which outlives the chat.
  function keep(playlistId: string, reply: PlaylistReply, resolution: AiResolution) {
    if (resolution.state !== "resolved" || resolution.found.length === 0) return;
    aiUnsavedPlaylists.put({
      id: playlistId,
      title: reply.title,
      cover: reply.cover,
      songs: resolution.found,
    });
    aiPlaylistColors.fill(playlistId);
  }

  // The conversation to write to: the one being continued, or a new one; null when it could not be stored (the chat goes on unstored).
  // A conversation started after the user switched is used by that ask alone: it is not the one now open.
  async function ensureConversation(mine: number): Promise<AiConversationRef | null> {
    if (conversation.current !== null) return conversation.current;
    const started = await aiHistory.start();
    if (started.kind !== "success") return null;
    if (generation.current === mine) setConversation(started.data);
    return started.data;
  }

  async function ask(userId: number, text: string, userEntry: ChatEntry | null) {
    inFlight.current = true;
    setPending(true);
    // What this answer belongs to: if the user opens another conversation or leaves this one meanwhile, it is stored and never drawn.
    const mine = generation.current;
    const gone = () => unmounted.current || generation.current !== mine;
    // The answer's id is taken before any await, so the next message never takes it.
    const answerId = nextId.current++;
    const stored = await ensureConversation(mine);
    const reserved =
      stored !== null &&
      (
        await aiHistory.reserve(stored.id, userEntry?.role === "user" ? userEntry : null, {
          seq: answerId,
          forSeq: userId,
        })
      ).kind === "success";
    const outcome = await aiChat.ask({ history, message: text, context });
    // The state below is set only while the chat is open on this conversation; the writes happen either way.
    let late = gone();
    if (outcome.kind !== "reply") {
      const entry = entryFor(outcome, answerId, userId);
      if (!late) {
        setEntries((current) => [...current, entry]);
        inFlight.current = false;
        setPending(false);
      }
      if (reserved) await aiHistory.fill(stored.id, entry, userId, null);
      return;
    }
    const { reply } = outcome;
    if (!late) {
      // The AI answered: it counts and enters the history whatever the resolve says.
      setHadReply(true);
      setLastOrigin({ prompt: text, provider: outcome.provider, model: outcome.model });
      setHistory((current) => [...current, { role: "user", text }, { role: "assistant", reply }]);
    }
    let entry: AiEntry;
    let resolution: AiResolution | null = null;
    const playlistId = `ai-${String(stored?.createdAt ?? openedTime)}-${String(answerId)}`;
    if (reply.type === "playlist") {
      if (!late) setResolving(true);
      resolution = resolutionOf(await ai.resolveTracks(reply.tracks));
      late = gone();
      if (!late) keep(playlistId, reply, resolution);
      entry = {
        id: answerId,
        role: "ai",
        kind: "playlist",
        reply,
        playlistId,
        origin: { prompt: text, provider: outcome.provider, model: outcome.model },
        resolution,
        vote: null,
      };
    } else if (reply.type === "answer") {
      entry = { id: answerId, role: "ai", kind: "answer", reply };
    } else {
      entry = { id: answerId, role: "ai", kind: "refusal", forId: userId };
    }
    if (!late) {
      inFlight.current = false;
      setEntries((current) => [...current, entry]);
      setPending(false);
      setResolving(false);
    }
    const filled = reserved
      ? await aiHistory.fill(stored.id, entry, userId, {
          provider: outcome.provider,
          model: outcome.model,
        })
      : null;
    // A late playlist is kept only when its place was still there.
    if (
      late &&
      resolution !== null &&
      reply.type === "playlist" &&
      filled?.kind === "success" &&
      filled.data
    ) {
      keep(playlistId, reply, resolution);
    }
  }

  function send(raw: string) {
    const text = raw.trim();
    if (text.length === 0 || inFlight.current || load === "loading") return;
    // Set before the first await, so a second send in the same tick is ignored.
    inFlight.current = true;
    leftFrom.current = null;
    const id = nextId.current++;
    const entry: ChatEntry = { id, role: "user", text };
    // After a failed read the first send starts a new conversation: the drawn one is now this one, so the failed-read message and its retry go away.
    setLoad("ready");
    setEntries((current) => [...current, entry]);
    void ask(id, text, entry);
  }

  // Drops the failed answer and sends the same message again, without drawing it twice.
  function retry(userId: number) {
    if (inFlight.current || isClosed()) return;
    const user = entries.find((entry) => entry.id === userId);
    if (user?.role !== "user") return;
    setEntries((current) =>
      current.filter(
        (entry) => !(entry.role === "ai" && "forId" in entry && entry.forId === userId),
      ),
    );
    inFlight.current = true;
    const stored = conversation.current;
    if (stored !== null) void aiHistory.removeAnswers(stored.id, userId);
    void ask(userId, user.text, null);
  }

  // A failed resolve again, with the same tracks: the reply was valid, only the lookup failed, so the AI is not asked again.
  async function resolveAgain(entryId: number) {
    if (inFlight.current) return;
    const found = entries.find((candidate) => candidate.id === entryId);
    if (found?.role !== "ai" || found.kind !== "playlist") return;
    if (found.resolution.state !== "failed") return;
    inFlight.current = true;
    setPending(true);
    setResolving(true);
    const mine = generation.current;
    const tracks: readonly AiTrack[] = found.reply.tracks;
    const resolution = resolutionOf(await ai.resolveTracks(tracks));
    // Closed, or another conversation is open now: nothing is drawn or stored into it.
    if (isClosed() || generation.current !== mine) return;
    keep(found.playlistId, found.reply, resolution);
    inFlight.current = false;
    setEntries((current) =>
      current.map((entry) =>
        entry.id === entryId && entry.role === "ai" && entry.kind === "playlist"
          ? { ...entry, resolution }
          : entry,
      ),
    );
    setPending(false);
    setResolving(false);
    const stored = conversation.current;
    if (stored !== null) await aiHistory.setResolution(stored.id, entryId, resolution);
  }

  // The user's vote on a playlist: marks the drawn entry and stores it with its message; the first vote stays, a second is ignored.
  function vote(entryId: number, value: AiPlaylistVote) {
    const target = entries.find((entry) => entry.id === entryId);
    if (target?.role !== "ai" || target.kind !== "playlist" || target.vote !== null) return;
    setEntries((current) =>
      current.map((entry) =>
        entry.id === entryId && entry.role === "ai" && entry.kind === "playlist"
          ? { ...entry, vote: value }
          : entry,
      ),
    );
    const stored = conversation.current;
    if (stored !== null) void aiHistory.setVote(stored.id, entryId, value);
  }

  // An empty conversation, the previous one stays stored; the chat is drawn empty at once.
  async function startNew() {
    if (inFlight.current || load !== "ready" || entries.length === 0) return;
    inFlight.current = true;
    leftFrom.current = null;
    const started = await aiHistory.start();
    setConversation(started.kind === "success" ? started.data : null);
    nextId.current = 0;
    setOpenedAt(0);
    setEntries([]);
    setHistory([]);
    inFlight.current = false;
  }

  // Reads another conversation and continues it from the next send. What was on its way in the one open is stored in its own place and never drawn here.
  function open(id: number) {
    if (id === currentId && load === "ready") return;
    generation.current += 1;
    inFlight.current = false;
    setPending(false);
    setResolving(false);
    setConversation(null);
    leftFrom.current = null;
    setTarget(id);
    setLoad("loading");
    setReads((current) => current + 1);
  }

  // The open conversation was deleted: the chat is empty and a new conversation is started, as "New conversation" does, with no leaving animation (the chat is under the history).
  function leave(id: number) {
    if (id !== currentId) return;
    generation.current += 1;
    const mine = generation.current;
    setPending(false);
    setResolving(false);
    setEntries([]);
    setHistory([]);
    nextId.current = 0;
    setOpenedAt(0);
    setLoad("ready");
    leftFrom.current = id;
    setConversation(null);
    // Held while the new conversation is started, so a send cannot race it.
    inFlight.current = true;
    void aiHistory.start().then((started) => {
      if (generation.current !== mine) return;
      setConversation(started.kind === "success" ? started.data : null);
      inFlight.current = false;
    });
  }

  // The undo of a delete (or a delete that failed): reads the conversation again, only while nothing was sent or opened since.
  function restore(id: number) {
    if (leftFrom.current !== id) return;
    open(id);
  }

  const canStartNew = load !== "loading" && !pending && entries.length > 0;

  return {
    entries,
    currentId,
    opening,
    pending,
    resolving,
    hadReply,
    lastOrigin,
    openedAt,
    load,
    reload,
    startNew,
    open,
    leave,
    restore,
    canStartNew,
    send,
    retry,
    resolveAgain,
    vote,
  };
}
