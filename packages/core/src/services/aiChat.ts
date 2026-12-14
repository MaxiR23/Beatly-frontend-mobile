// INFO: the AI chat service: one question to the chosen AI with the user's own key, answered with one validated reply; the key and the chosen AI and model are read right before every request, the history is bounded, the track context goes as a delimited data block in the newest user turn only, and nothing here logs, returns or throws the key, the messages or the reply; a failure is a typed outcome (ADR 039 (b)).
import { aiReplySchema, type AiReply } from "../domain/aiReply.ts";
import type { AiKeyStorePort } from "../ports/aiKey.ts";
import type { HttpPort } from "../ports/http.ts";
import type { LogPort } from "../ports/log.ts";
import type { StoragePort } from "../ports/storage.ts";
import { createClaudeClient } from "./aiClaude.ts";
import { createGeminiClient } from "./aiGemini.ts";
import { AI_SYSTEM_INSTRUCTIONS } from "./aiInstructions.ts";
import { decodeRecord, readAiSelection } from "./aiKey.ts";
import { createOpenAiClient } from "./aiOpenAi.ts";
import type { AiGenerateOutcome, AiProviderClient, AiProviderId, AiTurn } from "./aiProvider.ts";
import type { StorageFailure } from "./recentSearches.ts";

// Messages sent to the AI, counting the new one.
export const AI_HISTORY_LIMIT = 10;
// ChatGPT counts its reasoning in it; 30 tracks of JSON need well under it.
export const AI_MAX_OUTPUT_TOKENS = 4096;
// Generation is slower than a model list, which keeps the 15 s of the client.
export const AI_TIMEOUT_MS = 45_000;
// The longest message the user can type.
export const AI_MAX_MESSAGE_CHARS = 500;

export interface AiTrackContext {
  readonly title: string;
  readonly artist: string;
  readonly album: string | null;
}

export type AiChatMessage =
  | { readonly role: "user"; readonly text: string }
  | { readonly role: "assistant"; readonly reply: AiReply };

export interface AiAskInput {
  readonly history: readonly AiChatMessage[];
  readonly message: string;
  readonly context: AiTrackContext | null;
}

export type AiAskOutcome =
  | {
      readonly kind: "reply";
      readonly reply: AiReply;
      readonly provider: AiProviderId;
      readonly model: string;
    }
  // The AI answered with something that is not the reply format, or did not finish.
  | { readonly kind: "invalid" }
  | { readonly kind: "key_rejected" }
  | { readonly kind: "no_key" }
  | { readonly kind: "failed"; readonly cause: "timeout" | "network" | "status" | "schema" }
  | StorageFailure;

export interface AiChatService {
  ask(input: AiAskInput): Promise<AiAskOutcome>;
}

// The values are JSON-encoded and `<` and `>` escaped, so no value can close the block.
function contextBlock(context: AiTrackContext): string {
  const json = JSON.stringify({
    title: context.title,
    artist: context.artist,
    album: context.album,
  })
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e");
  return `<now_playing>${json}</now_playing>`;
}

function turnsOf(input: AiAskInput): readonly AiTurn[] {
  const past: AiTurn[] = input.history.map((m) =>
    m.role === "user"
      ? { role: "user", text: m.text }
      : { role: "assistant", text: JSON.stringify(m.reply) },
  );
  const text =
    input.context === null ? input.message : `${contextBlock(input.context)}\n${input.message}`;
  const turns = [...past, { role: "user" as const, text }].slice(-AI_HISTORY_LIMIT);
  // The first one sent is a user message.
  const firstUser = turns.findIndex((t) => t.role === "user");
  return turns.slice(firstUser);
}

export function createAiChatService(deps: {
  http: HttpPort;
  store: AiKeyStorePort;
  storage: StoragePort;
  log: LogPort;
  timeoutMs?: number;
  clients?: Readonly<Record<AiProviderId, AiProviderClient>>;
}): AiChatService {
  const { store, storage, log } = deps;
  const clientDeps = { http: deps.http, log, timeoutMs: deps.timeoutMs ?? AI_TIMEOUT_MS };
  const clients: Readonly<Record<AiProviderId, AiProviderClient>> = deps.clients ?? {
    claude: createClaudeClient(clientDeps),
    openai: createOpenAiClient(clientDeps),
    gemini: createGeminiClient(clientDeps),
  };

  function replyOf(
    outcome: AiGenerateOutcome,
    provider: AiProviderId,
    model: string,
  ): AiAskOutcome {
    switch (outcome.kind) {
      case "refusal":
        return { kind: "reply", reply: { type: "refusal" }, provider, model };
      case "key_rejected":
        return { kind: "key_rejected" };
      case "failed":
        log.warn("ai_chat.failed", { provider, cause: outcome.cause });
        return { kind: "failed", cause: outcome.cause };
      case "incomplete":
        log.warn("ai_chat.invalid", { provider, cause: "incomplete" });
        return { kind: "invalid" };
      case "text": {
        let json: unknown;
        try {
          json = JSON.parse(outcome.text);
        } catch {
          log.warn("ai_chat.invalid", { provider, cause: "not_json" });
          return { kind: "invalid" };
        }
        const parsed = aiReplySchema.safeParse(json);
        if (!parsed.success) {
          log.warn("ai_chat.invalid", { provider, cause: "schema" });
          return { kind: "invalid" };
        }
        return { kind: "reply", reply: parsed.data, provider, model };
      }
    }
  }

  return {
    async ask(input) {
      // The key and the choice are read right before the request, never cached.
      let record: ReturnType<typeof decodeRecord>;
      let selection: Awaited<ReturnType<typeof readAiSelection>>;
      try {
        record = decodeRecord(await store.read());
        selection = await readAiSelection(storage, log);
      } catch {
        log.warn("ai_chat.read");
        return { kind: "storage_failure", cause: "read" };
      }
      const provider = selection?.provider ?? record?.provider ?? "claude";
      if (record?.provider !== provider) return { kind: "no_key" };
      // A key with no stored model (issue 180's raw key) uses the AI's recommended one.
      const model = selection?.model?.id ?? clients[provider].recommendedModel;
      const outcome = await clients[provider].generate({
        key: record.key,
        model,
        system: AI_SYSTEM_INSTRUCTIONS,
        turns: turnsOf(input),
        maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
      });
      return replyOf(outcome, provider, model);
    },
  };
}
