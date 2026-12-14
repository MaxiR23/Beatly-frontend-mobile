// INFO: the Gemini (Google) client of the AI provider interface over the http port: lists the models that can generate content and answers one question, with the user's key in `x-goog-api-key` on a fixed URL, never in the URL; only the first page of up to 1000 models is read (ADR 039).
import { geminiInteractionSchema, geminiModelsSchema } from "../domain/aiProviders.ts";
import { aiReplyJsonSchema } from "../domain/aiReply.ts";
import { DEFAULT_TIMEOUT_MS } from "../http/client.ts";
import type { HttpPort } from "../ports/http.ts";
import type { LogPort } from "../ports/log.ts";
import {
  generationOf,
  parseLenient,
  sendTimed,
  verdictOf,
  type AiModel,
  type AiProviderClient,
} from "./aiProvider.ts";

// Fixed in the code: there is no setting, env value or argument that changes them (ADR 039).
export const GEMINI_MODELS_URL =
  "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000";
export const GEMINI_INTERACTIONS_URL =
  "https://generativelanguage.googleapis.com/v1beta/interactions";
export const GEMINI_KEYS_PAGE_URL = "https://aistudio.google.com/apikey";
export const GEMINI_RECOMMENDED_MODEL = "gemini-4-hydrogen";

const MODEL_PREFIX = "models/";

export function createGeminiClient(deps: {
  http: HttpPort;
  log: LogPort;
  timeoutMs?: number;
}): AiProviderClient {
  const { log } = deps;
  const timed = { http: deps.http, log, timeoutMs: deps.timeoutMs ?? DEFAULT_TIMEOUT_MS };

  const parse = (body: string): readonly AiModel[] => {
    const parsed = parseLenient(body, geminiModelsSchema, "gemini", log);
    if (parsed === null) return [];
    return parsed.models
      .filter((m) => m.supportedGenerationMethods?.includes("generateContent") === true)
      .map((m) => {
        const id = m.name.startsWith(MODEL_PREFIX) ? m.name.slice(MODEL_PREFIX.length) : m.name;
        return { id, name: m.displayName ?? id };
      });
  };

  return {
    id: "gemini",
    keysPageUrl: GEMINI_KEYS_PAGE_URL,
    recommendedModel: GEMINI_RECOMMENDED_MODEL,
    async listModels(key) {
      const sent = await sendTimed(
        timed,
        {
          method: "GET",
          url: GEMINI_MODELS_URL,
          headers: { accept: "application/json", "x-goog-api-key": key },
        },
        "ai_gemini.verify",
      );
      return verdictOf(sent, "gemini", log, parse);
    },
    async generate(request) {
      const sent = await sendTimed(
        timed,
        {
          method: "POST",
          url: GEMINI_INTERACTIONS_URL,
          headers: { "x-goog-api-key": request.key, "content-type": "application/json" },
          // The history travels as typed steps, never as `previous_interaction_id`: nothing is kept on the provider's side. The assistant step mirrors the response's shape (not read verbatim in the docs).
          body: JSON.stringify({
            model: request.model,
            input: request.turns.map((t) => ({
              type: t.role === "user" ? "user_input" : "model_output",
              content: [{ type: "text", text: t.text }],
            })),
            system_instruction: request.system,
            generation_config: { max_output_tokens: request.maxOutputTokens },
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: aiReplyJsonSchema("typeArray"),
            },
            store: false,
          }),
        },
        "ai_gemini.generate",
      );
      return generationOf(sent, "gemini", log, geminiInteractionSchema, (interaction) => {
        // Safety blocks are not documented: anything that is not completed with a text could not be answered.
        if (interaction.status !== "completed") {
          log.warn("ai_gemini.generate_state");
          return { kind: "failed", cause: "schema" };
        }
        const text = interaction.steps
          .filter((step) => step.type === "model_output")
          .flatMap((step) => step.content)
          .filter((part) => part.type === "text")
          .map((part) => part.text ?? "")
          .join("");
        return text === "" ? { kind: "failed", cause: "schema" } : { kind: "text", text };
      });
    },
  };
}
