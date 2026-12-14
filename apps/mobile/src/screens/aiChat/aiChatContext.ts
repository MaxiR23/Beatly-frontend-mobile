// INFO: how a component asks for the AI chat to open: the host at the root provides open(), and a component outside a host (a unit test) gets a function that does nothing.
import { createContext, useContext } from "react";

export interface AiChatLauncher {
  open: () => void;
}

export const AiChatContext = createContext<AiChatLauncher>({ open: () => undefined });

export function useAiChat(): AiChatLauncher {
  return useContext(AiChatContext);
}
