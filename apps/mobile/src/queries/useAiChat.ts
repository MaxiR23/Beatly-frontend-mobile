// INFO: one chat session over the AI chat service, kept in this hook's state only: the messages drawn, whether an answer is on its way and whether the AI has answered at all. Nothing goes through TanStack Query (a query or a mutation keeps its data and variables in its cache past the screen), and nothing is stored or logged: the conversation is gone when the component that holds the hook unmounts, which is when the chat closes (ADR 039 (b)). The history sent to the AI holds only the exchanges that got a reply; a request that failed is not part of it. An outcome of the service is drawn as an AI entry, never its message.
import type { AiAskOutcome, AiChatMessage, AiReply, AiTrackContext } from "@beatly/core";
import { useRef, useState } from "react";

import { useCore } from "../providers/CoreProvider.tsx";

export type ChatEntry =
  | { readonly id: number; readonly role: "user"; readonly text: string }
  | {
      readonly id: number;
      readonly role: "ai";
      readonly kind: "answer" | "playlist";
      readonly reply: Extract<AiReply, { type: "answer" | "playlist" }>;
    }
  | {
      readonly id: number;
      readonly role: "ai";
      readonly kind: "refusal" | "invalid" | "unanswered" | "key_rejected";
      // The user entry this one answers, so a retry resends it.
      readonly forId: number;
    };

function entryFor(outcome: AiAskOutcome, id: number, forId: number): ChatEntry {
  switch (outcome.kind) {
    case "reply":
      return outcome.reply.type === "refusal"
        ? { id, role: "ai", kind: "refusal", forId }
        : { id, role: "ai", kind: outcome.reply.type, reply: outcome.reply };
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
  const { aiChat } = useCore();
  const [entries, setEntries] = useState<readonly ChatEntry[]>([]);
  const [history, setHistory] = useState<readonly AiChatMessage[]>([]);
  const [pending, setPending] = useState(false);
  const [hadReply, setHadReply] = useState(false);
  // Set synchronously, so a second send in the same render is ignored; state alone would still read false.
  const inFlight = useRef(false);
  const nextId = useRef(0);

  async function ask(userId: number, text: string) {
    inFlight.current = true;
    setPending(true);
    const outcome = await aiChat.ask({ history, message: text, context });
    inFlight.current = false;
    const entry = entryFor(outcome, nextId.current++, userId);
    setEntries((current) => [...current, entry]);
    if (outcome.kind === "reply") {
      setHadReply(true);
      setHistory((current) => [
        ...current,
        { role: "user", text },
        { role: "assistant", reply: outcome.reply },
      ]);
    }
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

  return { entries, pending, hadReply, send, retry };
}
