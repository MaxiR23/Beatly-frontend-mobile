// INFO: the host of the AI chat, mounted once at the root around the navigators: it provides the launcher (open) and draws the chat as a full-screen panel rising over the whole app, which scales and darkens behind it (RisingPanel). The track menu opens it with a song, kept for the session as the chat's fixed context; the tab opens it without one. It opens only while the chosen AI has a key that works, and closes by itself if that stops being true. The chat's screen exists only from the start of the opening to the end of the closing, and each opening gets its own (a key per opening, so a reopen during the close animation remounts it too), so each opening reads the stored conversation again (the conversation is no longer erased when the chat closes: it is kept on the phone, ADR 039 (i)). Opening a playlist from a card closes the panel the same way and pushes that playlist's route; the playlist itself lives in core's store of unsaved AI playlists, so it outlives the chat.
import type { PlayableTrack } from "@beatly/core";
import { RisingPanel } from "@beatly/ui/native";
import { useRouter } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";

import { useAiActive } from "../../queries/useAiKey.ts";
import { useReduceMotion } from "../player/useReduceMotion.ts";
import { AiChatContext } from "./aiChatContext.ts";
import { AiChatScreen } from "./AiChatScreen.tsx";

export function AiChatHost({ children }: { readonly children: ReactNode }) {
  const active = useAiActive();
  const router = useRouter();
  const reduceMotion = useReduceMotion();
  const [open, setOpen] = useState(false);
  const [track, setTrack] = useState<PlayableTrack | null>(null);
  // One per opening: a reopen during the close animation, which keeps the panel mounted, still reads the stored conversation again.
  const [session, setSession] = useState(0);

  useEffect(() => {
    if (!active && open) setOpen(false);
  }, [active, open]);

  const launcher = {
    open: (options?: { track?: PlayableTrack }) => {
      if (!active) return;
      setTrack(options?.track ?? null);
      setSession((n) => n + 1);
      setOpen(true);
    },
  };

  return (
    <AiChatContext.Provider value={launcher}>
      <RisingPanel
        open={open}
        reduceMotion={reduceMotion}
        panel={
          <AiChatScreen
            key={session}
            track={track}
            onRequestClose={() => {
              setOpen(false);
            }}
            onOpenPlaylist={(href) => {
              // Closes the panel with its exit animation and pushes the route at once, like the player's openInTab: it resolves in the tab the user was in.
              setOpen(false);
              router.push(href);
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
