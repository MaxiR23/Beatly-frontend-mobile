// INFO: the ChatGPT (OpenAI) client of the AI provider interface over the http port: lists the models and answers one question with the user's key as a bearer token on a fixed URL and keeps the text ones by id, because no field tells them apart (ADR 039).
import { openAiModelsSchema, openAiResponseSchema } from "../domain/aiProviders.ts";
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
export const OPENAI_MODELS_URL = "https://api.openai.com/v1/models";
export const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
export const OPENAI_KEYS_PAGE_URL = "https://platform.openai.com/settings/organization/api-keys";
export const OPENAI_RECOMMENDED_MODEL = "gpt-6.3-astra";

const NON_TEXT_MARKERS = [
  "audio",
  "realtime",
  "image",
  "tts",
  "transcribe",
  "embedding",
  "moderation",
  "search",
] as const;

// A guess by construction: the models list has no field for text models, so an id is a text model when it starts with `gpt-` and has no known non-text marker. The one place to change when OpenAI names its models differently.
export function isTextModel(id: string): boolean {
  return id.startsWith("gpt-") && !NON_TEXT_MARKERS.some((marker) => id.includes(marker));
}

export function createOpenAiClient(deps: {
  http: HttpPort;
  log: LogPort;
  timeoutMs?: number;
}): AiProviderClient {
  const { log } = deps;
  const timed = { http: deps.http, log, timeoutMs: deps.timeoutMs ?? DEFAULT_TIMEOUT_MS };

  const parse = (body: string): readonly AiModel[] => {
    const parsed = parseLenient(body, openAiModelsSchema, "openai", log);
    if (parsed === null) return [];
    return parsed.data.filter((m) => isTextModel(m.id)).map((m) => ({ id: m.id, name: m.id }));
  };

  return {
    id: "openai",
    keysPageUrl: OPENAI_KEYS_PAGE_URL,
    recommendedModel: OPENAI_RECOMMENDED_MODEL,
    async listModels(key) {
      const sent = await sendTimed(
        timed,
        {
          method: "GET",
          url: OPENAI_MODELS_URL,
          headers: { accept: "application/json", authorization: `Bearer ${key}` },
        },
        "ai_openai.verify",
      );
      return verdictOf(sent, "openai", log, parse);
    },
    async generate(request) {
      const sent = await sendTimed(
        timed,
        {
          method: "POST",
          url: OPENAI_RESPONSES_URL,
          headers: {
            authorization: `Bearer ${request.key}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: request.model,
            instructions: request.system,
            input: request.turns.map((t) => ({ role: t.role, content: t.text })),
            max_output_tokens: request.maxOutputTokens,
            // Not kept on the provider's side.
            store: false,
            text: {
              format: {
                type: "json_schema",
                name: "beatly_reply",
                schema: aiReplyJsonSchema("anyOf"),
                strict: true,
              },
            },
          }),
        },
        "ai_openai.generate",
      );
      return generationOf(sent, "openai", log, openAiResponseSchema, (response) => {
        const parts = response.output
          .filter((item) => item.type === "message")
          .flatMap((item) => item.content);
        if (parts.some((part) => part.type === "refusal")) return { kind: "refusal" };
        const incomplete =
          (response.status !== undefined &&
            response.status !== null &&
            response.status !== "completed") ||
          (response.incomplete_details !== undefined && response.incomplete_details !== null);
        if (incomplete) return { kind: "incomplete" };
        // No top-level output_text is read: the docs do not show one.
        const text = parts
          .filter((part) => part.type === "output_text")
          .map((part) => part.text ?? "")
          .join("");
        return text === "" ? { kind: "incomplete" } : { kind: "text", text };
      });
    },
  };
}
