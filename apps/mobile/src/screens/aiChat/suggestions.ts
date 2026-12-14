// INFO: the two sets of suggestions of the chat's empty state, as i18n keys of the aiChat namespace, in the order they are drawn: the one while a song is loaded and the general one.
export interface Suggestion {
  readonly tag: "tags.song" | "tags.playlist" | "tags.music";
  readonly label:
    | "suggestions.lyrics"
    | "suggestions.recording"
    | "suggestions.similar"
    | "suggestions.workout"
    | "suggestions.study"
    | "suggestions.preparty"
    | "suggestions.trap";
}

export const songSuggestions: readonly Suggestion[] = [
  { tag: "tags.song", label: "suggestions.lyrics" },
  { tag: "tags.song", label: "suggestions.recording" },
  { tag: "tags.playlist", label: "suggestions.similar" },
  { tag: "tags.playlist", label: "suggestions.workout" },
];

export const generalSuggestions: readonly Suggestion[] = [
  { tag: "tags.playlist", label: "suggestions.workout" },
  { tag: "tags.playlist", label: "suggestions.study" },
  { tag: "tags.playlist", label: "suggestions.preparty" },
  { tag: "tags.music", label: "suggestions.trap" },
];
