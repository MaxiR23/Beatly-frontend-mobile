// INFO: the Claude (Anthropic) client of the AI provider interface over the http port: lists the text models with the user's key on a fixed URL, `x-api-key` and `anthropic-version`; only the first page of up to 1000 models is read, and no model is retired (ADR 039).
import { claudeModelsSchema } from "../domain/aiProviders.ts";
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

// Fixed in the code: there is no setting, env value or argument that changes them (ADR 038, ADR 039).
export const CLAUDE_MODELS_URL = "https://api.anthropic.com/v1/models?limit=1000";
// One version for the models list and the messages call; in it `temperature` returns 400, so it is never sent.
export const ANTHROPIC_VERSION = "2026-10-21";
export const CLAUDE_KEYS_PAGE_URL = "https://platform.claude.com/keys/api-keys";
export const CLAUDE_RECOMMENDED_MODEL = "claude-sonnet-5-5";

export function createClaudeClient(deps: {
  http: HttpPort;
  log: LogPort;
  timeoutMs?: number;
}): AiProviderClient {
  const { log } = deps;
  const timed = { http: deps.http, log, timeoutMs: deps.timeoutMs ?? DEFAULT_TIMEOUT_MS };

  const parse = (body: string): readonly AiModel[] => {
    const parsed = parseLenient(body, claudeModelsSchema, "claude", log);
    if (parsed === null) return [];
    return parsed.data
      .filter((m) => m.lifecycle !== "retired")
      .map((m) => ({ id: m.id, name: m.display_name ?? m.id }));
  };

  return {
    id: "claude",
    keysPageUrl: CLAUDE_KEYS_PAGE_URL,
    recommendedModel: CLAUDE_RECOMMENDED_MODEL,
    async listModels(key) {
      const sent = await sendTimed(
        timed,
        {
          method: "GET",
          url: CLAUDE_MODELS_URL,
          headers: {
            accept: "application/json",
            "x-api-key": key,
            "anthropic-version": ANTHROPIC_VERSION,
          },
        },
        "ai_claude.verify",
      );
      return verdictOf(sent, "claude", log, parse);
    },
  };
}
