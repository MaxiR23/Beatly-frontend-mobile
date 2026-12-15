// INFO: the phrases of the AI's working line (AiWorking) per task, as i18n keys of the aiChat namespace in the order they advance: the question list (an answer being asked), the playlist list (a playlist being resolved) and the web list (defined for the web search; nothing draws it yet).
export type WorkingTask = "question" | "playlist";

type WorkingKey =
  | "working.question.thinking"
  | "working.question.listening"
  | "working.question.composing"
  | "working.playlist.vibe"
  | "working.playlist.picking"
  | "working.playlist.ordering"
  | "working.playlist.finishing"
  | "working.web.searching"
  | "working.web.digging"
  | "working.web.reading"
  | "working.web.composing";

export const workingPhrases: Record<WorkingTask | "web", readonly WorkingKey[]> = {
  question: [
    "working.question.thinking",
    "working.question.listening",
    "working.question.composing",
  ],
  playlist: [
    "working.playlist.vibe",
    "working.playlist.picking",
    "working.playlist.ordering",
    "working.playlist.finishing",
  ],
  web: [
    "working.web.searching",
    "working.web.digging",
    "working.web.reading",
    "working.web.composing",
  ],
};
