// INFO: the AI covers' "seen" list: the ids of the playlists whose cover entrance already played on this device (the newest 500 kept), over the storage port; a corrupt stored value reads as none and is logged; never throws.
import { z } from "zod";

import type { LogPort } from "../ports/log.ts";
import type { StoragePort } from "../ports/storage.ts";

export const AI_COVERS_SEEN_KEY = "beatly-ai-covers-seen";
export const AI_COVERS_SEEN_LIMIT = 500;

export interface AiCoverSeenFailure {
  readonly kind: "storage_failure";
  readonly cause: "read" | "write";
}
export type AiCoverSeenOutcome =
  { readonly kind: "success"; readonly data: boolean } | AiCoverSeenFailure;

export interface AiCoverSeenService {
  hasSeen(id: string): Promise<AiCoverSeenOutcome>;
  markSeen(id: string): Promise<AiCoverSeenOutcome>;
}

const storedSchema = z.array(z.string());

export function createAiCoverSeenService(deps: {
  storage: StoragePort;
  log: LogPort;
}): AiCoverSeenService {
  const { storage, log } = deps;

  const failure = (cause: AiCoverSeenFailure["cause"]): AiCoverSeenFailure => {
    log.warn(`ai_cover_seen.${cause}`);
    return { kind: "storage_failure", cause };
  };

  // The stored ids, oldest first. A corrupt value reads as none.
  async function read(): Promise<{ ids: readonly string[] } | AiCoverSeenFailure> {
    let raw: string | null;
    try {
      raw = await storage.get(AI_COVERS_SEEN_KEY);
    } catch {
      return failure("read");
    }
    if (raw === null) return { ids: [] };
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      log.warn("ai_cover_seen.schema");
      return { ids: [] };
    }
    const parsed = storedSchema.safeParse(json);
    if (!parsed.success) {
      log.warn("ai_cover_seen.schema");
      return { ids: [] };
    }
    return { ids: parsed.data };
  }

  return {
    async hasSeen(id) {
      const stored = await read();
      if ("kind" in stored) return stored;
      return { kind: "success", data: stored.ids.includes(id) };
    },
    async markSeen(id) {
      const stored = await read();
      if ("kind" in stored) return stored;
      const next = [...stored.ids.filter((seen) => seen !== id), id].slice(-AI_COVERS_SEEN_LIMIT);
      try {
        await storage.set(AI_COVERS_SEEN_KEY, JSON.stringify(next));
      } catch {
        return failure("write");
      }
      return { kind: "success", data: true };
    },
  };
}
