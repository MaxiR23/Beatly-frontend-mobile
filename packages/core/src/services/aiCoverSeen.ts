// INFO: the AI covers' "seen" lists: the ids of the playlists whose cover entrance already played on this device, per place (the card and the header; the newest 500 of each kept), over the storage port; stored as {"v":2,"card":[...],"header":[...]}, and a legacy array of ids reads as seen in the header only (until now only the header wrote it); a corrupt stored value reads as none and is logged; never throws.
import { z } from "zod";

import type { LogPort } from "../ports/log.ts";
import type { StoragePort } from "../ports/storage.ts";

export const AI_COVERS_SEEN_KEY = "beatly-ai-covers-seen";
export const AI_COVERS_SEEN_LIMIT = 500;

export type AiCoverPlace = "card" | "header";

export interface AiCoverSeenFailure {
  readonly kind: "storage_failure";
  readonly cause: "read" | "write";
}
export type AiCoverSeenOutcome =
  { readonly kind: "success"; readonly data: boolean } | AiCoverSeenFailure;

export interface AiCoverSeenService {
  hasSeen(id: string, place: AiCoverPlace): Promise<AiCoverSeenOutcome>;
  markSeen(id: string, place: AiCoverPlace): Promise<AiCoverSeenOutcome>;
}

interface SeenLists {
  readonly card: readonly string[];
  readonly header: readonly string[];
}

const storedSchema = z.union([
  z.array(z.string()),
  z.object({ v: z.literal(2), card: z.array(z.string()), header: z.array(z.string()) }),
]);

export function createAiCoverSeenService(deps: {
  storage: StoragePort;
  log: LogPort;
}): AiCoverSeenService {
  const { storage, log } = deps;

  const failure = (cause: AiCoverSeenFailure["cause"]): AiCoverSeenFailure => {
    log.warn(`ai_cover_seen.${cause}`);
    return { kind: "storage_failure", cause };
  };

  // The stored ids per place, oldest first. A corrupt value reads as none.
  async function read(): Promise<{ lists: SeenLists } | AiCoverSeenFailure> {
    let raw: string | null;
    try {
      raw = await storage.get(AI_COVERS_SEEN_KEY);
    } catch {
      return failure("read");
    }
    if (raw === null) return { lists: { card: [], header: [] } };
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      log.warn("ai_cover_seen.schema");
      return { lists: { card: [], header: [] } };
    }
    const parsed = storedSchema.safeParse(json);
    if (!parsed.success) {
      log.warn("ai_cover_seen.schema");
      return { lists: { card: [], header: [] } };
    }
    const data = parsed.data;
    return { lists: Array.isArray(data) ? { card: [], header: data } : data };
  }

  return {
    async hasSeen(id, place) {
      const stored = await read();
      if ("kind" in stored) return stored;
      return { kind: "success", data: stored.lists[place].includes(id) };
    },
    async markSeen(id, place) {
      const stored = await read();
      if ("kind" in stored) return stored;
      const next: SeenLists = {
        ...stored.lists,
        [place]: [...stored.lists[place].filter((seen) => seen !== id), id].slice(
          -AI_COVERS_SEEN_LIMIT,
        ),
      };
      try {
        await storage.set(AI_COVERS_SEEN_KEY, JSON.stringify({ v: 2, ...next }));
      } catch {
        return failure("write");
      }
      return { kind: "success", data: true };
    },
  };
}
