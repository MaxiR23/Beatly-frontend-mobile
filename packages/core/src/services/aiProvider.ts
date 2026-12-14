// INFO: the AI provider interface every AI implements (Claude, ChatGPT, Gemini) over the http port, and the shared timed send: the race, the abort and the late rejection of a request to an AI's fixed host; it never logs the request, the URL's query, a header or the body, so the key cannot leave through a log (ADR 038, ADR 039).
import type { z } from "zod";

import type { HttpPort, HttpRequest } from "../ports/http.ts";
import type { LogPort } from "../ports/log.ts";

export type AiProviderId = "claude" | "openai" | "gemini";
// The order the provider sheet draws them in.
export const AI_PROVIDERS: readonly AiProviderId[] = ["claude", "openai", "gemini"];

export interface AiModel {
  readonly id: string;
  readonly name: string;
}

export type AiModelsVerdict =
  | { readonly kind: "valid"; readonly models: readonly AiModel[] }
  | { readonly kind: "invalid" }
  | { readonly kind: "could_not_verify" };

export interface AiTurn {
  readonly role: "user" | "assistant";
  readonly text: string;
}

export interface AiGenerateRequest {
  readonly key: string;
  readonly model: string;
  readonly system: string;
  readonly turns: readonly AiTurn[];
  readonly maxOutputTokens: number;
}

export type AiGenerateOutcome =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "refusal" }
  | { readonly kind: "key_rejected" }
  | { readonly kind: "incomplete" }
  | {
      readonly kind: "failed";
      readonly cause: "timeout" | "network" | "status" | "schema";
    };

export interface AiProviderClient {
  readonly id: AiProviderId;
  readonly keysPageUrl: string;
  readonly recommendedModel: string;
  // Asks the AI for its text models with the key: 200 is valid, 401 and 403 invalid, anything else could not verify.
  listModels(key: string): Promise<AiModelsVerdict>;
  // One question to the AI with the one reply format; the outcome never carries the key, the prompt or the body.
  generate(request: AiGenerateRequest): Promise<AiGenerateOutcome>;
}

export interface AiClientDeps {
  readonly http: HttpPort;
  readonly log: LogPort;
  readonly timeoutMs: number;
}

export type TimedSend =
  | { readonly kind: "response"; readonly status: number; readonly body: string }
  | { readonly kind: "timeout" }
  | { readonly kind: "network" };

const TIMED_OUT = Symbol("timed_out");

export async function sendTimed(
  deps: AiClientDeps,
  request: Omit<HttpRequest, "signal">,
  event: string,
): Promise<TimedSend> {
  const { http, log, timeoutMs } = deps;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>((resolveTimer) => {
    timer = setTimeout(() => {
      resolveTimer(TIMED_OUT);
      controller.abort();
    }, timeoutMs);
  });

  try {
    const sent = http.send({ ...request, signal: controller.signal });
    // The timer must win even if the port ignores the signal.
    const raced = await Promise.race([sent, timeout]);
    if (raced === TIMED_OUT) {
      // A late rejection of the abandoned send must not surface as unhandled.
      sent.catch(() => undefined);
      log.warn(`${event}_timeout`, { timeoutMs });
      return { kind: "timeout" };
    }
    return { kind: "response", status: raced.status, body: raced.body };
  } catch {
    // Never the error's message: a library error is not trusted to leave the key out.
    log.warn(`${event}_network`);
    return { kind: "network" };
  } finally {
    clearTimeout(timer);
  }
}

// The constant if the list has it, else the first model, else the constant as its own name.
export function recommendedOf(models: readonly AiModel[], constant: string): AiModel {
  return models.find((m) => m.id === constant) ?? models[0] ?? { id: constant, name: constant };
}

// Moves the recommended model to the front, keeping the order of the rest.
export function withRecommendedFirst(
  models: readonly AiModel[],
  recommendedId: string,
): readonly AiModel[] {
  const first = models.find((m) => m.id === recommendedId);
  return first === undefined ? models : [first, ...models.filter((m) => m.id !== recommendedId)];
}

// Shared by the three clients: the status rule over a timed send and a parser of the 200 body.
export function verdictOf(
  sent: TimedSend,
  id: AiProviderId,
  log: LogPort,
  parse: (body: string) => readonly AiModel[],
): AiModelsVerdict {
  if (sent.kind !== "response") return { kind: "could_not_verify" };
  if (sent.status === 200) return { kind: "valid", models: parse(sent.body) };
  if (sent.status === 401 || sent.status === 403) {
    log.info(`ai_${id}.invalid`, { status: sent.status });
    return { kind: "invalid" };
  }
  log.warn(`ai_${id}.verify_status`, { status: sent.status });
  return { kind: "could_not_verify" };
}

// Reads a 200 body leniently: a body that is not JSON or does not fit the schema is logged by event name only and reads as nothing.
export function parseLenient<S extends z.ZodType>(
  body: string,
  schema: S,
  id: AiProviderId,
  log: LogPort,
): z.infer<S> | null {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    log.warn(`ai_${id}.models_schema`);
    return null;
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    log.warn(`ai_${id}.models_schema`);
    return null;
  }
  return parsed.data;
}

// The generation counterpart of verdictOf: 200 is read with the AI's schema, 401 and 403 are the key, anything else is a failure; logs carry event names, statuses and causes only.
export function generationOf<S extends z.ZodType>(
  sent: TimedSend,
  id: AiProviderId,
  log: LogPort,
  schema: S,
  read: (data: z.infer<S>) => AiGenerateOutcome,
): AiGenerateOutcome {
  if (sent.kind !== "response") return { kind: "failed", cause: sent.kind };
  if (sent.status === 401 || sent.status === 403) {
    log.info(`ai_${id}.generate_rejected`, { status: sent.status });
    return { kind: "key_rejected" };
  }
  if (sent.status !== 200) {
    log.warn(`ai_${id}.generate_status`, { status: sent.status });
    return { kind: "failed", cause: "status" };
  }
  let json: unknown;
  try {
    json = JSON.parse(sent.body);
  } catch {
    log.warn(`ai_${id}.generate_schema`);
    return { kind: "failed", cause: "schema" };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    log.warn(`ai_${id}.generate_schema`);
    return { kind: "failed", cause: "schema" };
  }
  return read(parsed.data);
}
