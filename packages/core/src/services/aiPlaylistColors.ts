// INFO: fills the colors an AI playlist's songs came without: about 1 s after it is asked, one POST /images/colors with the songs' small urls, then only the pending ones after 1, 2 and 4 s (4 requests at most per run; unavailable is not asked again); each ready color goes to the unsaved playlists store and to the playback queue; any failure ends the run, logged and never shown; the colors learned in the session are remembered, so a playlist saved during its run keeps them.
import type { SearchSong } from "../domain/search.ts";
import type { LogPort } from "../ports/log.ts";
import type { AiUnsavedPlaylists } from "./aiUnsavedPlaylists.ts";
import type { ImagesService } from "./images.ts";
import type { PlaybackController } from "./playback.ts";
import { sleep } from "./sleep.ts";

export const COLORS_FIRST_ASK_MS = 1000;
export const COLORS_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000];

export interface AiPlaylistColors {
  // Asks for the colors the songs lack and hands them to the store and the queue. songs defaults to the unsaved playlist's; nothing missing asks nothing; one run per playlist at a time. Never throws.
  fill(id: string, songs?: readonly SearchSong[]): void;
}

export function createAiPlaylistColors(deps: {
  images: ImagesService;
  unsaved: Pick<AiUnsavedPlaylists, "get" | "setColors">;
  playback: Pick<PlaybackController, "setImageColors">;
  log: LogPort;
}): AiPlaylistColors {
  const { images, unsaved, playback, log } = deps;
  // Learned in this session, by small url: a playlist saved during its run loses its store entry, not these.
  const known = new Map<string, string>();
  const running = new Set<string>();

  const deliver = (id: string, colors: ReadonlyMap<string, string>): void => {
    if (colors.size === 0) return;
    unsaved.setColors(id, colors);
    playback.setImageColors(colors);
  };

  async function run(id: string, urls: readonly string[]): Promise<void> {
    let pending = urls;
    for (const wait of [COLORS_FIRST_ASK_MS, ...COLORS_RETRY_DELAYS_MS]) {
      await sleep(wait);
      const outcome = await images.getColors(pending);
      if (outcome.kind !== "success") {
        log.warn("ai_playlist_colors.failed", {
          kind: outcome.kind,
          detail: outcome.kind === "api_failure" ? outcome.reason : outcome.cause,
        });
        return;
      }
      const ready = new Map<string, string>();
      const left: string[] = [];
      for (const item of outcome.data.colors) {
        if (item.status === "ready") ready.set(item.url, item.color);
        else if (item.status === "pending") left.push(item.url);
      }
      for (const [url, color] of ready) known.set(url, color);
      deliver(id, ready);
      if (left.length === 0) return;
      pending = left;
    }
    log.info("ai_playlist_colors.still_pending", { count: pending.length });
  }

  return {
    fill: (id, songs = unsaved.get(id)?.songs ?? []) => {
      const learned = new Map<string, string>();
      const ask = new Set<string>();
      for (const { image } of songs) {
        if (image === null || (image.color ?? null) !== null) continue;
        const color = known.get(image.small);
        if (color === undefined) ask.add(image.small);
        else learned.set(image.small, color);
      }
      deliver(id, learned);
      if (ask.size === 0 || running.has(id)) return;
      running.add(id);
      void run(id, [...ask]).finally(() => running.delete(id));
    },
  };
}
