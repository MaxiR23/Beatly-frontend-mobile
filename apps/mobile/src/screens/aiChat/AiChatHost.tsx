// INFO: the host of the AI chat, mounted once at the root around the navigators: it provides the launcher (open) and draws the chat as a full-screen panel rising over the whole app, which scales and darkens behind it (RisingPanel). It opens only while the chosen AI has a key that works, and closes by itself if that stops being true. The chat's screen exists only from the start of the opening to the end of the closing, so the conversation, which lives in its state, is erased when it closes.
import { RisingPanel } from "@beatly/ui/native";
import { useEffect, useState, type ReactNode } from "react";

import { useAiActive } from "../../queries/useAiKey.ts";
import { useReduceMotion } from "../player/useReduceMotion.ts";
import { AiChatContext } from "./aiChatContext.ts";
import { AiChatScreen } from "./AiChatScreen.tsx";

export function AiChatHost({ children }: { readonly children: ReactNode }) {
  const active = useAiActive();
  const reduceMotion = useReduceMotion();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!active && open) setOpen(false);
  }, [active, open]);

  const launcher = {
    open: () => {
      if (active) setOpen(true);
    },
  };

  return (
    <AiChatContext.Provider value={launcher}>
      <RisingPanel
        open={open}
        reduceMotion={reduceMotion}
        panel={
          <AiChatScreen
            onRequestClose={() => {
              setOpen(false);
            }}
          />
        }
        testID="ai-chat-host"
      >
        {children}
      </RisingPanel>
    </AiChatContext.Provider>
  );
}
