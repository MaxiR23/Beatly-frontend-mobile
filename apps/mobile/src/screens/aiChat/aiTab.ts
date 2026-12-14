// INFO: the AI tab's entry and which tabs the bar shows: the four tabs, plus the AI one only while the chosen AI has a key that works. The AI tab is a trigger, never a destination: it opens the chat instead of a screen.
export const aiTab = {
  name: "ai",
  fill: false,
  label: "ai",
  icon: "sparkles",
  sf: "sparkles",
} as const;

export function tabsFor<T extends { readonly name: string }>(
  tabs: readonly T[],
  aiActive: boolean,
): readonly (T | typeof aiTab)[] {
  return aiActive ? [...tabs, aiTab] : tabs;
}

export function isAiTab(name: string): boolean {
  return name === aiTab.name;
}
