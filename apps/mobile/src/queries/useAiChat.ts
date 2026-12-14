// INFO: one chat session over the AI chat service, kept in this hook's state only: the messages drawn, whether an answer is on its way and whether the AI has answered at all and where the last answer came from (the user's request, the AI and the model, for the session feedback). Nothing goes through TanStack Query (a query or a mutation keeps its data and variables in its cache past the screen), and nothing is stored or logged: the conversation is gone when the component that holds the hook unmounts, which is when the chat closes (ADR 039 (b)); the one exception is a found playlist's title, cover and songs, and nothing else, which go to core's in-memory store of unsaved AI playlists and outlive the chat while the app is open (ADR 039 (h)). The history sent to the AI holds only the exchanges that got a reply (a playlist reply included, whatever its resolve answered); a request that failed is not part of it. A playlist reply is resolved against the Beatly API before it is drawn, and a failed resolve is retried without asking the AI again; the resolve is not a query because its answer is no-store and the session's data dies with the chat. An outcome of the service is drawn as an AI entry, never its message.
import type {
  AiAskOutcome,
  AiChatMessage,
  AiProviderId,
  AiReply,
  AiTrack,
  AiTrackContext,
  HttpOutcome,
  ResolveTracksResult,
  SearchSong,
} from "@beatly/core";
import { useRef, useState } from "react";

import { useCore } from "../providers/CoreProvider.tsx";

export type PlaylistReply = Extract<AiReply, { type: "playlist" }>;

// Where a playlist reply came from: what the user asked, and the AI and model that answered.
export interface AiPlaylistOrigin {
  readonly prompt: string;
  readonly provider: AiProviderId;
  readonly model: string;
}

export type AiResolution =
  | { readonly state: "resolved"; readonly found: readonly SearchSong[]; readonly notFound: number }
  | { readonly state: "failed" }
  | { readonly state: "rate_limited" };

export type ChatEntry =
  | { readonly id: number; readonly role: "user"; readonly text: string }
  | {
      readonly id: number;
      readonly role: "ai";
      readonly kind: "answer";
      readonly reply: Extract<AiReply, { type: "answer" }>;
    }
  | {
      readonly id: number;
      readonly role: "ai";
      readonly kind: "playlist";
      readonly reply: PlaylistReply;
      // The id of the unsaved playlist: its store entry, its route and its playback source.
      readonly playlistId: string;
      readonly origin: AiPlaylistOrigin;
      readonly resolution: AiResolution;
    }
  | {
      readonly id: number;
      readonly role: "ai";
      readonly kind: "refusal" | "invalid" | "unanswered" | "key_rejected";
      // The user entry this one answers, so a retry resends it.
      readonly forId: number;
    };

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
): ChatEntry {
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
  const { aiChat, ai, aiUnsavedPlaylists } = useCore();
  const [entries, setEntries] = useState<readonly ChatEntry[]>([]);
  const [history, setHistory] = useState<readonly AiChatMessage[]>([]);
  const [pending, setPending] = useState(false);
  const [hadReply, setHadReply] = useState(false);
  const [lastOrigin, setLastOrigin] = useState<AiPlaylistOrigin | null>(null);
  // Set synchronously, so a second send in the same render is ignored; state alone would still read false.
  const inFlight = useRef(false);
  const nextId = useRef(0);
  // Part of the id of an unsaved AI playlist (its store entry, route and playback source), so no two sessions share one.
  const [sessionStartedAt] = useState(() => Date.now());

  // A resolved playlist with at least one song goes to core's in-memory store, which outlives the chat while the app is open.
  function keep(playlistId: string, reply: PlaylistReply, resolution: AiResolution) {
    if (resolution.state !== "resolved" || resolution.found.length === 0) return;
    aiUnsavedPlaylists.put({
      id: playlistId,
      title: reply.title,
      cover: reply.cover,
      songs: resolution.found,
    });
  }

  async function ask(userId: number, text: string) {
    inFlight.current = true;
    setPending(true);
    const outcome = await aiChat.ask({ history, message: text, context });
    if (outcome.kind !== "reply") {
      const entry = entryFor(outcome, nextId.current++, userId);
      setEntries((current) => [...current, entry]);
      inFlight.current = false;
      setPending(false);
      return;
    }
    // The AI answered: it counts and enters the history whatever the resolve says.
    setHadReply(true);
    setLastOrigin({ prompt: text, provider: outcome.provider, model: outcome.model });
    setHistory((current) => [
      ...current,
      { role: "user", text },
      { role: "assistant", reply: outcome.reply },
    ]);
    const { reply } = outcome;
    let entry: ChatEntry;
    if (reply.type === "playlist") {
      const resolution = resolutionOf(await ai.resolveTracks(reply.tracks));
      const id = nextId.current++;
      const playlistId = `ai-${String(sessionStartedAt)}-${String(id)}`;
      keep(playlistId, reply, resolution);
      entry = {
        id,
        role: "ai",
        kind: "playlist",
        reply,
        playlistId,
        origin: { prompt: text, provider: outcome.provider, model: outcome.model },
        resolution,
      };
    } else if (reply.type === "answer") {
      entry = { id: nextId.current++, role: "ai", kind: "answer", reply };
    } else {
      entry = { id: nextId.current++, role: "ai", kind: "refusal", forId: userId };
    }
    inFlight.current = false;
    setEntries((current) => [...current, entry]);
    setPending(false);
  }

  function send(raw: string) {
    const text = raw.trim();
    if (text.length === 0 || inFlight.current) return;
    const id = nextId.current++;
    setEntries((current) => [...current, { id, role: "user", text }]);
    void ask(id, text);
  }

  // Drops the failed answer and sends the same message again, without drawing it twice.
  function retry(userId: number) {
    if (inFlight.current) return;
    const user = entries.find((entry) => entry.id === userId);
    if (user?.role !== "user") return;
    setEntries((current) =>
      current.filter(
        (entry) => !(entry.role === "ai" && "forId" in entry && entry.forId === userId),
      ),
    );
    void ask(userId, user.text);
  }

  // A failed resolve again, with the same tracks: the reply was valid, only the lookup failed, so the AI is not asked again.
  async function resolveAgain(entryId: number) {
    if (inFlight.current) return;
    const target = entries.find((entry) => entry.id === entryId);
    if (target?.role !== "ai" || target.kind !== "playlist") return;
    if (target.resolution.state !== "failed") return;
    inFlight.current = true;
    setPending(true);
    const tracks: readonly AiTrack[] = target.reply.tracks;
    const resolution = resolutionOf(await ai.resolveTracks(tracks));
    keep(target.playlistId, target.reply, resolution);
    inFlight.current = false;
    setEntries((current) =>
      current.map((entry) =>
        entry.id === entryId && entry.role === "ai" && entry.kind === "playlist"
          ? { ...entry, resolution }
          : entry,
      ),
    );
    setPending(false);
  }

  return { entries, pending, hadReply, lastOrigin, send, retry, resolveAgain };
}
