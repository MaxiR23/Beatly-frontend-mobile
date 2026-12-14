// INFO: the Early Beta feedback hooks. useSendAiFeedback sends one feedback and forgets it: the service logs a failure by event and cause, so the outcome is dropped here and nothing of it reaches the screen; it is not a mutation, so nothing keeps the user's prompt or comment in a cache. useSessionFeedbackDue answers whether the session sheet may show (not yet shown on this local day; false when the device storage fails, because the sheet is optional and showing it twice is worse than missing one) and marks it shown.
import type { AiFeedbackInput } from "@beatly/core";

import { useCore } from "../providers/CoreProvider.tsx";

export function useSendAiFeedback() {
  const { ai } = useCore();
  return {
    send: (input: AiFeedbackInput): void => {
      void ai.sendFeedback(input);
    },
  };
}

export function useSessionFeedbackDue() {
  const { aiFeedbackDay } = useCore();
  return {
    isDue: async (): Promise<boolean> => {
      const outcome = await aiFeedbackDay.shownToday();
      return outcome.kind === "success" && !outcome.data;
    },
    markShown: (): void => {
      void aiFeedbackDay.markShown();
    },
  };
}
