// INFO: the ai service over docs/api/ai.md: sendFeedback posts what the user thinks of an AI playlist or of a session (POST /ai/feedback) as telemetry of the beta: every text is trimmed and cut to the contract's limits in code points, a prompt or comment with a control character the backend rejects is dropped (never edited) so the rest still lands, an absent optional field is omitted, and a failed send is returned as an outcome and logged by event, kind and cause only, never with the prompt, the comment or the model; it never throws and the screen shows nothing of it. resolveTracks turns the tracks an AI suggested (artist and title) into songs of the catalog, found in the request's order, with the count that did not resolve; nothing found is a success with found [], and a 429 rate_limited is an api failure outcome, never thrown.
import { z } from "zod";

import {
  AI_FEEDBACK_LIMITS,
  hasControlCharacters,
  resolveTracksResultSchema,
  type AiFeedbackBody,
  type AiFeedbackMood,
  type AiFeedbackReason,
  type ResolveTracksResult,
} from "../domain/ai.ts";
import type { AiTrack } from "../domain/aiReply.ts";
import type { HttpClient } from "../http/client.ts";
import type { HttpOutcome } from "../http/outcome.ts";
import type { LogPort } from "../ports/log.ts";
import type { AiProviderId } from "./aiProvider.ts";

// What the app gives: the origin of the result (the AI and model that answered, what the user asked) and the amounts, plus the vote or the mood.
export type AiFeedbackInput = {
  readonly provider: AiProviderId;
  readonly model: string;
  readonly prompt?: string | undefined;
  readonly tracksRequested?: number | undefined;
  readonly tracksFound?: number | undefined;
  readonly playlistId?: string | undefined;
} & (
  | {
      readonly kind: "playlist";
      readonly vote: "up" | "down";
      readonly reason?: AiFeedbackReason | undefined;
    }
  | {
      readonly kind: "session";
      readonly mood: AiFeedbackMood;
      readonly comment?: string | undefined;
    }
);

// By code points, as the backend measures: never splits a surrogate pair.
function cut(value: string, limit: number): string {
  return Array.from(value.trim()).slice(0, limit).join("");
}

// A line break and a tab are the only control characters the backend accepts in a free text.
const TEXT_ALLOWED: ReadonlySet<string> = new Set(["\n", "\r", "\t"]);

export interface AiService {
  sendFeedback(input: AiFeedbackInput): Promise<HttpOutcome<null>>;
  resolveTracks(tracks: readonly AiTrack[]): Promise<HttpOutcome<ResolveTracksResult>>;
}

export function createAiService(deps: { client: HttpClient; log: LogPort }): AiService {
  const { client, log } = deps;

  // The text cut to its limit, or undefined when it is blank or the backend would reject it (then logged by field, never its value).
  const freeText = (field: "prompt" | "comment", value: string | undefined) => {
    if (value === undefined) return undefined;
    const text = cut(value, AI_FEEDBACK_LIMITS.text);
    if (text === "") return undefined;
    if (hasControlCharacters(text, TEXT_ALLOWED)) {
      log.warn("ai_feedback.text_dropped", { field });
      return undefined;
    }
    return text;
  };

  return {
    async sendFeedback(input) {
      const prompt = freeText("prompt", input.prompt);
      const comment = input.kind === "session" ? freeText("comment", input.comment) : undefined;
      const { tracksRequested, tracksFound } = input;
      const common = {
        provider: input.provider,
        model: cut(input.model, AI_FEEDBACK_LIMITS.model),
        ...(prompt === undefined ? {} : { prompt }),
        ...(tracksRequested === undefined ? {} : { tracks_requested: tracksRequested }),
        // Sent only with the requested amount, and never above it (the backend rejects both).
        ...(tracksRequested !== undefined &&
        tracksFound !== undefined &&
        tracksFound <= tracksRequested
          ? { tracks_found: tracksFound }
          : {}),
        ...(input.playlistId === undefined ? {} : { playlist_id: input.playlistId }),
      };
      const body: AiFeedbackBody =
        input.kind === "playlist"
          ? {
              ...common,
              kind: "playlist",
              vote: input.vote,
              ...(input.reason === undefined ? {} : { reason: input.reason }),
            }
          : {
              ...common,
              kind: "session",
              mood: input.mood,
              ...(comment === undefined ? {} : { comment }),
            };
      const outcome = await client.request({
        method: "POST",
        path: "/ai/feedback",
        body,
        schema: z.null(),
      });
      if (outcome.kind !== "success") {
        log.warn("ai_feedback.dropped", {
          kind: outcome.kind,
          detail: outcome.kind === "api_failure" ? outcome.reason : outcome.cause,
        });
      }
      return outcome;
    },
    resolveTracks: (tracks) =>
      client.request({
        method: "POST",
        path: "/ai/resolve-tracks",
        body: { tracks: tracks.map(({ artist, title }) => ({ artist, title })) },
        schema: resolveTracksResultSchema,
      }),
  };
}
