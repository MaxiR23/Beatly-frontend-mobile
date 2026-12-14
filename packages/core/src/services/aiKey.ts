// INFO: the user's own AI key and the chosen AI: the status (none, or active with the last four characters, the AI and its model), choosing the AI (which removes the previous AI's key), saving a key only after that AI accepts it on its fixed URL, the model list and the chosen model, and removing the key; the key is one JSON record in the secure store, the chosen AI and model are in storage, and the key never leaves in an outcome, a log field or an error, and nothing here throws (ADR 038, ADR 039).
import { z } from "zod";

import { DEFAULT_TIMEOUT_MS } from "../http/client.ts";
import type { AiKeyStorePort } from "../ports/aiKey.ts";
import type { HttpPort } from "../ports/http.ts";
import type { LogPort } from "../ports/log.ts";
import type { StoragePort } from "../ports/storage.ts";
import { createClaudeClient } from "./aiClaude.ts";
import { createGeminiClient } from "./aiGemini.ts";
import { createOpenAiClient } from "./aiOpenAi.ts";
import {
  recommendedOf,
  withRecommendedFirst,
  type AiModel,
  type AiProviderClient,
  type AiProviderId,
} from "./aiProvider.ts";
import type { StorageFailure } from "./recentSearches.ts";

export const AI_SELECTION_KEY = "beatly-ai-selection";

export interface AiKeyActive {
  readonly kind: "active";
  readonly provider: AiProviderId;
  readonly lastFour: string;
  readonly model: AiModel | null;
  // True when the chosen model is the one this AI recommends.
  readonly recommended: boolean;
}
export type AiKeyStatus = { readonly kind: "none"; readonly provider: AiProviderId } | AiKeyActive;
export type AiKeyStatusOutcome =
  { readonly kind: "success"; readonly data: AiKeyStatus } | StorageFailure;
export type AiKeySaveOutcome =
  | { readonly kind: "saved"; readonly data: AiKeyActive }
  | { readonly kind: "invalid" }
  | { readonly kind: "could_not_verify" }
  | StorageFailure;
export type AiKeyRemoveOutcome =
  | {
      readonly kind: "success";
      readonly data: { readonly kind: "none"; readonly provider: AiProviderId };
    }
  | StorageFailure;
export interface AiModelChoices {
  // The recommended one first, the rest in the order the AI returned them.
  readonly models: readonly AiModel[];
  readonly recommendedId: string;
  readonly chosenId: string | null;
}
export type AiModelsOutcome =
  | { readonly kind: "success"; readonly data: AiModelChoices }
  | { readonly kind: "no_key" }
  | { readonly kind: "invalid" }
  | { readonly kind: "could_not_verify" }
  | StorageFailure;

export interface AiKeyService {
  // Reads the stores on every call; nothing is cached in core.
  status(): Promise<AiKeyStatusOutcome>;
  keysPageUrl(provider: AiProviderId): string;
  // Choosing another AI removes the stored key first, then stores the choice with no model; the same AI changes nothing.
  choose(provider: AiProviderId): Promise<AiKeyStatusOutcome>;
  // Verifies the trimmed candidate with the chosen AI and writes it only when that AI accepts it; a stored key stays until then.
  save(candidate: string): Promise<AiKeySaveOutcome>;
  // The models the stored key enables, asked of the AI the key belongs to.
  models(): Promise<AiModelsOutcome>;
  chooseModel(model: AiModel): Promise<AiKeyStatusOutcome>;
  // Removes the key only; the chosen AI stays.
  remove(): Promise<AiKeyRemoveOutcome>;
}

export const providerSchema = z.enum(["claude", "openai", "gemini"]);
const recordSchema = z.object({ v: z.literal(1), provider: providerSchema, key: z.string() });
const selectionSchema = z.object({
  provider: providerSchema,
  model: z.object({ id: z.string(), name: z.string() }).nullable(),
  recommendedId: z.string().nullable(),
});
export type Selection = z.infer<typeof selectionSchema>;
export interface KeyRecord {
  readonly provider: AiProviderId;
  readonly key: string;
}

function encodeRecord(provider: AiProviderId, key: string): string {
  return JSON.stringify({ v: 1, provider, key });
}

// Issue 180 stored the raw key, and Claude was its only AI. Never logs `raw`.
export function decodeRecord(raw: string | null): KeyRecord | null {
  if (raw === null || raw === "") return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { provider: "claude", key: raw };
  }
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    return { provider: "claude", key: raw };
  }
  const parsed = recordSchema.safeParse(json);
  if (!parsed.success || parsed.data.key === "") return null;
  return { provider: parsed.data.provider, key: parsed.data.key };
}

// null when nothing is stored or what is stored is not a selection; a corrupt value is logged by event name only. Rejects when the storage does.
export async function readAiSelection(
  storage: StoragePort,
  log: LogPort,
): Promise<Selection | null> {
  const raw = await storage.get(AI_SELECTION_KEY);
  if (raw === null) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    log.warn("ai_key.selection_schema");
    return null;
  }
  const parsed = selectionSchema.safeParse(json);
  if (!parsed.success) {
    log.warn("ai_key.selection_schema");
    return null;
  }
  return parsed.data;
}

export function createAiKeyService(deps: {
  http: HttpPort;
  store: AiKeyStorePort;
  storage: StoragePort;
  log: LogPort;
  timeoutMs?: number;
  clients?: Readonly<Record<AiProviderId, AiProviderClient>>;
}): AiKeyService {
  const { store, storage, log } = deps;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const clientDeps = { http: deps.http, log, timeoutMs };
  const clients: Readonly<Record<AiProviderId, AiProviderClient>> = deps.clients ?? {
    claude: createClaudeClient(clientDeps),
    openai: createOpenAiClient(clientDeps),
    gemini: createGeminiClient(clientDeps),
  };

  const failure = (cause: StorageFailure["cause"]): StorageFailure => {
    log.warn(cause === "read" ? "ai_key.read" : "ai_key.write");
    return { kind: "storage_failure", cause };
  };

  const readSelection = (): Promise<Selection | null> => readAiSelection(storage, log);

  async function writeSelection(selection: Selection): Promise<void> {
    await storage.set(AI_SELECTION_KEY, JSON.stringify(selection));
  }

  interface Stored {
    readonly record: KeyRecord | null;
    readonly selection: Selection | null;
    readonly raw: string | null;
    // The chosen AI: the selection's, else the record's, else Claude.
    readonly provider: AiProviderId;
  }

  async function readStored(): Promise<Stored | StorageFailure> {
    let raw: string | null;
    let selection: Selection | null;
    try {
      raw = await store.read();
      selection = await readSelection();
    } catch {
      return failure("read");
    }
    const record = decodeRecord(raw);
    return {
      record,
      selection,
      raw,
      provider: selection?.provider ?? record?.provider ?? "claude",
    };
  }

  const isFailure = (value: Stored | StorageFailure): value is StorageFailure => "kind" in value;

  // Active only when the stored key belongs to the chosen AI: a key is never used for another one.
  function statusOf(stored: Stored): AiKeyStatus {
    const { record, selection, provider } = stored;
    if (record?.provider !== provider) return { kind: "none", provider };
    // A key with no stored model (issue 180's raw key) uses the AI's recommended one; nothing is written for it.
    const fallback = clients[provider].recommendedModel;
    const model = selection?.model ?? { id: fallback, name: fallback };
    return {
      kind: "active",
      provider,
      lastFour: record.key.slice(-4),
      model,
      recommended: model.id === (selection?.recommendedId ?? fallback),
    };
  }

  return {
    async status() {
      const stored = await readStored();
      if (isFailure(stored)) return stored;
      return { kind: "success", data: statusOf(stored) };
    },

    keysPageUrl: (provider) => clients[provider].keysPageUrl,

    async choose(provider) {
      const stored = await readStored();
      if (isFailure(stored)) return stored;
      if (stored.provider === provider) return { kind: "success", data: statusOf(stored) };
      try {
        if (stored.raw !== null) await store.remove();
      } catch {
        return failure("write");
      }
      try {
        await writeSelection({ provider, model: null, recommendedId: null });
      } catch {
        return failure("write");
      }
      return { kind: "success", data: { kind: "none", provider } };
    },

    async save(candidate) {
      const key = candidate.trim();
      if (key === "") return { kind: "invalid" };
      const stored = await readStored();
      if (isFailure(stored)) return stored;
      const client = clients[stored.provider];
      const verdict = await client.listModels(key);
      if (verdict.kind === "invalid") return { kind: "invalid" };
      if (verdict.kind === "could_not_verify") return { kind: "could_not_verify" };
      const recommended = recommendedOf(verdict.models, client.recommendedModel);
      try {
        await store.write(encodeRecord(stored.provider, key));
        await writeSelection({
          provider: stored.provider,
          model: recommended,
          recommendedId: recommended.id,
        });
      } catch {
        return failure("write");
      }
      return {
        kind: "saved",
        data: {
          kind: "active",
          provider: stored.provider,
          lastFour: key.slice(-4),
          model: recommended,
          recommended: true,
        },
      };
    },

    async models() {
      // The key is read right before the request, never cached.
      const stored = await readStored();
      if (isFailure(stored)) return stored;
      const { record } = stored;
      if (record?.provider !== stored.provider) return { kind: "no_key" };
      const client = clients[record.provider];
      const verdict = await client.listModels(record.key);
      if (verdict.kind === "invalid") return { kind: "invalid" };
      if (verdict.kind === "could_not_verify") return { kind: "could_not_verify" };
      const recommendedId = recommendedOf(verdict.models, client.recommendedModel).id;
      return {
        kind: "success",
        data: {
          models: withRecommendedFirst(verdict.models, recommendedId),
          recommendedId,
          chosenId: stored.selection?.model?.id ?? recommendedId,
        },
      };
    },

    async chooseModel(model) {
      const stored = await readStored();
      if (isFailure(stored)) return stored;
      try {
        await writeSelection({
          provider: stored.provider,
          model: { id: model.id, name: model.name },
          recommendedId:
            stored.selection?.recommendedId ?? clients[stored.provider].recommendedModel,
        });
      } catch {
        return failure("write");
      }
      const after = await readStored();
      if (isFailure(after)) return after;
      return { kind: "success", data: statusOf(after) };
    },

    async remove() {
      try {
        await store.remove();
      } catch {
        return failure("write");
      }
      let selection: Selection | null;
      try {
        selection = await readSelection();
      } catch {
        return failure("read");
      }
      return { kind: "success", data: { kind: "none", provider: selection?.provider ?? "claude" } };
    },
  };
}
