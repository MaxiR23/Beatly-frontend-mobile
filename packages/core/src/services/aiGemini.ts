// INFO: the Gemini (Google) client of the AI provider interface over the http port: lists the models that can generate content with the user's key in `x-goog-api-key` on a fixed URL, never in the URL; only the first page of up to 1000 models is read (ADR 039).
import { geminiModelsSchema } from "../domain/aiProviders.ts";
import { DEFAULT_TIMEOUT_MS } from "../http/client.ts";
import type { HttpPort } from "../ports/http.ts";
import type { LogPort } from "../ports/log.ts";
import {
  parseLenient,
  sendTimed,
  verdictOf,
  type AiModel,
  type AiProviderClient,
} from "./aiProvider.ts";

// Fixed in the code: there is no setting, env value or argument that changes them (ADR 039).
export const GEMINI_MODELS_URL =
  "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000";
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
  };
}
