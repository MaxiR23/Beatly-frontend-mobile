// INFO: how a component asks for the AI chat to open: the host at the root provides open(), with the song to talk about when the track menu opens it (without one the chat follows what is playing), and a component outside a host (a unit test) gets a function that does nothing.
import type { PlayableTrack } from "@beatly/core";
import { createContext, useContext } from "react";

export interface AiChatLauncher {
  open: (options?: { track?: PlayableTrack }) => void;
}

export const AiChatContext = createContext<AiChatLauncher>({ open: () => undefined });

export function useAiChat(): AiChatLauncher {
  return useContext(AiChatContext);
}
