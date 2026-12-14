// INFO: the ai service over docs/api/ai.md: resolveTracks turns the tracks an AI suggested (artist and title) into songs of the catalog, found in the request's order, with the count that did not resolve; nothing found is a success with found [], and a 429 rate_limited is an api failure outcome, never thrown.
import type { AiTrack } from "../domain/aiReply.ts";
import { resolveTracksResultSchema, type ResolveTracksResult } from "../domain/ai.ts";
import type { HttpClient } from "../http/client.ts";
import type { HttpOutcome } from "../http/outcome.ts";
import type { LogPort } from "../ports/log.ts";

export interface AiService {
  resolveTracks(tracks: readonly AiTrack[]): Promise<HttpOutcome<ResolveTracksResult>>;
}

export function createAiService(deps: { client: HttpClient; log: LogPort }): AiService {
  const { client } = deps;
  return {
    resolveTracks: (tracks) =>
      client.request({
        method: "POST",
        path: "/ai/resolve-tracks",
        body: { tracks: tracks.map(({ artist, title }) => ({ artist, title })) },
        schema: resolveTracksResultSchema,
      }),
  };
}
