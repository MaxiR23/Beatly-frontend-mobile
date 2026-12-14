// INFO: the user's own AI key: its status (none, or active with the last four characters), saving it only after the AI provider accepts it on a fixed URL, and removing it; never returns, logs or throws the key, and never throws (ADR 038).
import { DEFAULT_TIMEOUT_MS } from "../http/client.ts";
import type { AiKeyStorePort } from "../ports/aiKey.ts";
import type { HttpPort } from "../ports/http.ts";
import type { LogPort } from "../ports/log.ts";
import type { StorageFailure } from "./recentSearches.ts";

// Fixed in the code: there is no setting, env value or argument that changes them (ADR 038).
export const CLAUDE_MODELS_URL = "https://api.anthropic.com/v1/models";
export const CLAUDE_API_VERSION = "2023-06-01";
export const CLAUDE_KEYS_PAGE_URL = "https://console.anthropic.com/settings/keys";

export type AiProviderId = "claude";
export interface AiProvider {
  readonly id: AiProviderId;
  readonly keysPageUrl: string;
}

export type AiKeyStatus =
  { readonly kind: "none" } | { readonly kind: "active"; readonly lastFour: string };
export type AiKeyStatusOutcome =
  { readonly kind: "success"; readonly data: AiKeyStatus } | StorageFailure;
export type AiKeySaveOutcome =
  | { readonly kind: "saved"; readonly data: Extract<AiKeyStatus, { kind: "active" }> }
  | { readonly kind: "invalid" }
  | { readonly kind: "could_not_verify" }
  | StorageFailure;
export type AiKeyRemoveOutcome =
  { readonly kind: "success"; readonly data: { readonly kind: "none" } } | StorageFailure;

export interface AiKeyService {
  readonly provider: AiProvider;
  // Reads the store on every call; nothing is cached in core.
  status(): Promise<AiKeyStatusOutcome>;
  // Verifies the trimmed candidate and writes it only when the provider accepts it; a stored key stays until then.
  save(candidate: string): Promise<AiKeySaveOutcome>;
  remove(): Promise<AiKeyRemoveOutcome>;
}

type Verdict = "valid" | "invalid" | "could_not_verify";

const TIMED_OUT = Symbol("timed_out");

export function createAiKeyService(deps: {
  http: HttpPort;
  store: AiKeyStorePort;
  log: LogPort;
  timeoutMs?: number;
}): AiKeyService {
  const { http, store, log } = deps;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const failure = (cause: StorageFailure["cause"]): StorageFailure => {
    log.warn(cause === "read" ? "ai_key.read" : "ai_key.write");
    return { kind: "storage_failure", cause };
  };

  async function verify(key: string): Promise<Verdict> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<typeof TIMED_OUT>((resolveTimer) => {
      timer = setTimeout(() => {
        resolveTimer(TIMED_OUT);
        controller.abort();
      }, timeoutMs);
    });

    let status: number;
    try {
      const sent = http.send({
        method: "GET",
        url: CLAUDE_MODELS_URL,
        headers: {
          accept: "application/json",
          "x-api-key": key,
          "anthropic-version": CLAUDE_API_VERSION,
        },
        signal: controller.signal,
      });
      // The timer must win even if the port ignores the signal.
      const raced = await Promise.race([sent, timeout]);
      if (raced === TIMED_OUT) {
        // A late rejection of the abandoned send must not surface as unhandled.
        sent.catch(() => undefined);
        log.warn("ai_key.verify_timeout", { timeoutMs });
        return "could_not_verify";
      }
      status = raced.status;
    } catch {
      // Never the error's message: a library error is not trusted to leave the key out.
      log.warn("ai_key.verify_network");
      return "could_not_verify";
    } finally {
      clearTimeout(timer);
    }

    if (status === 200) return "valid";
    if (status === 401 || status === 403) {
      log.info("ai_key.invalid", { status });
      return "invalid";
    }
    log.warn("ai_key.verify_status", { status });
    return "could_not_verify";
  }

  return {
    provider: { id: "claude", keysPageUrl: CLAUDE_KEYS_PAGE_URL },

    async status() {
      try {
        const value = await store.read();
        if (value === null || value === "") return { kind: "success", data: { kind: "none" } };
        return { kind: "success", data: { kind: "active", lastFour: value.slice(-4) } };
      } catch {
        return failure("read");
      }
    },

    async save(candidate) {
      const key = candidate.trim();
      if (key === "") return { kind: "invalid" };
      const verdict = await verify(key);
      if (verdict === "invalid") return { kind: "invalid" };
      if (verdict === "could_not_verify") return { kind: "could_not_verify" };
      try {
        await store.write(key);
      } catch {
        return failure("write");
      }
      return { kind: "saved", data: { kind: "active", lastFour: key.slice(-4) } };
    },

    async remove() {
      try {
        await store.remove();
      } catch {
        return failure("write");
      }
      return { kind: "success", data: { kind: "none" } };
    },
  };
}
