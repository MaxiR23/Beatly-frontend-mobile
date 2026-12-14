// INFO: the track menu's AI option intro flag: whether its first-time icon animation already played on this device, over the storage port; nothing stored reads as not seen, any stored value as seen, and a storage failure is an outcome with its cause; never throws.
import type { LogPort } from "../ports/log.ts";
import type { StoragePort } from "../ports/storage.ts";

export const AI_MENU_INTRO_KEY = "beatly-ai-menu-intro";
const SEEN = "seen";

export interface AiMenuIntroFailure {
  readonly kind: "storage_failure";
  readonly cause: "read" | "write";
}
export type AiMenuIntroOutcome =
  { readonly kind: "success"; readonly data: boolean } | AiMenuIntroFailure;

export interface AiMenuIntroService {
  isSeen(): Promise<AiMenuIntroOutcome>;
  markSeen(): Promise<AiMenuIntroOutcome>;
}

export function createAiMenuIntroService(deps: {
  storage: StoragePort;
  log: LogPort;
}): AiMenuIntroService {
  const { storage, log } = deps;

  const failure = (cause: AiMenuIntroFailure["cause"]): AiMenuIntroFailure => {
    log.warn(`ai_menu_intro.${cause}`);
    return { kind: "storage_failure", cause };
  };

  return {
    async isSeen() {
      try {
        return { kind: "success", data: (await storage.get(AI_MENU_INTRO_KEY)) !== null };
      } catch {
        return failure("read");
      }
    },
    async markSeen() {
      try {
        await storage.set(AI_MENU_INTRO_KEY, SEEN);
      } catch {
        return failure("write");
      }
      return { kind: "success", data: true };
    },
  };
}
