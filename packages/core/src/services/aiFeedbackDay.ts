// INFO: the day the AI session feedback sheet was last shown, kept on the device over the storage port as a local YYYY-MM-DD: shownToday is true only when the stored day is today's, so the sheet shows at most once a local day; nothing stored, or a value that is not a day (logged), reads as not shown; a storage failure is an outcome with its cause; never throws.
import type { LogPort } from "../ports/log.ts";
import type { StoragePort } from "../ports/storage.ts";
import type { StorageFailure } from "./recentSearches.ts";

export const AI_FEEDBACK_DAY_KEY = "beatly-ai-feedback-day";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type AiFeedbackDayOutcome<T> =
  { readonly kind: "success"; readonly data: T } | StorageFailure;

export interface AiFeedbackDayService {
  shownToday(): Promise<AiFeedbackDayOutcome<boolean>>;
  markShown(): Promise<AiFeedbackDayOutcome<null>>;
}

// The device's local calendar day, not the UTC one: "a day" is the user's.
function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear())}-${month}-${day}`;
}

export function createAiFeedbackDayService(deps: {
  storage: StoragePort;
  log: LogPort;
  now?: () => Date;
}): AiFeedbackDayService {
  const { storage, log, now = () => new Date() } = deps;

  const failure = (cause: StorageFailure["cause"]): StorageFailure => {
    log.warn(`ai_feedback_day.${cause}`);
    return { kind: "storage_failure", cause };
  };

  return {
    async shownToday() {
      let raw: string | null;
      try {
        raw = await storage.get(AI_FEEDBACK_DAY_KEY);
      } catch {
        return failure("read");
      }
      if (raw === null) return { kind: "success", data: false };
      if (!DAY.test(raw)) {
        // A corrupted value reads as not shown, so the next close replaces it.
        log.warn("ai_feedback_day.schema");
        return { kind: "success", data: false };
      }
      return { kind: "success", data: raw === localDay(now()) };
    },
    async markShown() {
      try {
        await storage.set(AI_FEEDBACK_DAY_KEY, localDay(now()));
      } catch {
        return failure("write");
      }
      return { kind: "success", data: null };
    },
  };
}
