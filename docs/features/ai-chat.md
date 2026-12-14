# AI chat

The Early Beta chat with the user's own AI: a full-screen conversation that rises over the whole app from the AI tab.

## Purpose

Ask about the song that is playing, or ask for a playlist, in plain language. It uses the AI the user chose in Settings with their own API key (ADR 038, ADR 039); nothing of it is visible without an active key. The AI only talks about music: anything else gets a refusal. The conversation lives only in memory and is erased when the chat closes. A playlist reply is resolved by the Beatly API into catalog songs and drawn as a result card with its cover, Play and Save (issue 182, group e); the feedback on it comes with group g.

## Layout

Token names only.

- The host (`AiChatHost`) wraps the root navigators in a `RisingPanel`: the app behind scales down to `motion.behindSheetScale` and darkens toward `color.overlay.backdrop` while the panel (`color.surface.base`) slides up from the window's bottom, opening over `motion.duration.slow` with `motion.easing.enter` and closing over `motion.duration.base` with `motion.easing.exit`. Under reduce motion nothing scales or moves and the panel and the dim fade over `motion.duration.base`.
- Header (`layout.controlHeight`, `spacing.sm` sides): an `IconButton` `chevronDown` that closes, and centered the AI's mark (`layout.aiMark` square, `radius.sm`, a diagonal `GradientFill` of `color.ai.badge`, a `sparkles` `Icon` at `icon.size.sm`) with "Early Beta" in `typography.subtitle`, balanced by a `layout.controlHeight` spacer.
- Now playing card (only with a track loaded): `color.surface.card`, `radius.md`, `spacing.md` padding, `layout.gap` between the `Cover` at `layout.rowCover`, the text ("Now playing" in `typography.meta` `color.text.secondary` over the title and artists in `typography.rowTitle`, one line) and `NowPlayingBars` with tone `ai` (`color.ai.accent`), `layout.gutter` from the sides.
- List: a scroll resting at the bottom, `layout.gutter` padding and `spacing.md` between its parts, scrolled to the end on every new message (without animation under reduce motion). Empty: a heading in `typography.display` and a subheading in `typography.body` `color.text.secondary`, centered, then four `SuggestionRow`s (`layout.controlHeight` at least, `radius.md`, `border.width` `color.surface.border` on `color.surface.raised`, the tag in `typography.label` tone `aiAccent` in a `layout.aiTag` column, the label in `typography.body`), `spacing.sm` apart; the two blocks enter like the detail cascade (`Cascade`, `motion.detailCascade`). Each new message enters the same way (opacity 0 and `motion.detailCascade.offset` lower, to rest, over `motion.detailCascade.duration`).
- Playlist card (`AiPlaylistCard`), an AI bubble `layout.aiResultShare` of the list wide on `color.surface.control` (`radius.lg`, corner `radius.xs` at the AI's side, `spacing.md` padding and gap): the intro in `typography.body`; a row with the `AiCover` at `layout.aiResultCover` and, `layout.gap` apart, the title (`typography.section`) over "Beatly · N canciones" (`typography.meta`, `color.text.secondary`, N the songs found); two `Button`s side by side, `spacing.sm` apart, `fill`: Reproducir (primary) and Guardar (secondary, a spinner while saving, "Guardada" and disabled once saved); the generic `ErrorText` under them when the save failed; a `border.width` divider in `color.overlay.subtle` and the footer slot after it only when a footer is given (the feedback, group g).
- Bubbles (`ChatBubble`): the user's on `color.accent.primary` with `color.text.inverse` text, aligned to the end, at most `layout.bubbleShare.user` of the list; the AI's on `color.surface.control`, aligned to the start, at most `layout.bubbleShare.ai`; `radius.lg` with the corner at the sender's side `radius.xs`; `spacing.md` by `spacing.lg` padding; text in `typography.body`.
- Typing indicator (`TypingDots`): three dots of `layout.typingDot` in `color.text.secondary`, `spacing.xs` apart, in an AI bubble; each loops opacity from `motion.typing.restOpacity` to 1 and rises `motion.typing.rise` over `motion.typing.period`, `motion.typing.stagger` after the one before; still and fully visible under reduce motion.
- Footer: `border.width` top border in `color.overlay.subtle`, `spacing.md` above, `layout.gutter` sides, the window's bottom inset plus `spacing.sm` below; the `MessageField` (a pill `layout.controlHeight` tall on `color.surface.control` with `border.width` `color.surface.border`, `typography.body` text, `color.text.tertiary` placeholder, its send button an `IconButton` `primaryCompact` with the `arrowUp` glyph, `spacing.sm` after it) and under it "It only answers about music." in `typography.meta` `color.text.secondary`, centered.

Differences from the design (`docs/design/ai/chat`), where the issue or the tokens win:

- Mockup sizes map to the nearest token role: bubble radius 18 to `radius.lg` (16), card radius 14 to `radius.md` (12), the 44 cover to `layout.rowCover` (40), the 24/800 heading to `typography.display` (28/800), the 15/21 text to `typography.body` (14/20), the 12/700 tag to `typography.label` (11/700, uppercase), the 5 dot gap to `spacing.xs` (4), the 10 by 14 bubble padding to `spacing.md` by `spacing.lg`.
- The mockup's home behind the chat has rounded corners (a device frame); here the app behind scales and darkens like the player's sheet, with no rounding.
- The mockup's playlist card subtitle ("Beatly · [N] canciones · {name}", with the AI's name) is "Beatly · N canciones" here, N being the songs found: the issue wins.
- The AI tab icon is violet in the mockup; the native iOS 26 tab bar has one tint for every tab, so the sparkles icon there uses the tab bar's colors. The now playing bars are violet (`color.ai.accent`) as in the mockup.
- The AI's text is not selectable (the `Text` of `@beatly/ui` takes no `selectable` prop, and the issue asks only for plain text).

## Platform differences

- iOS 26+: the AI tab is a `NativeTabs.Trigger` with `disabled` (shown, never selected) and a `tabPress` listener that opens the chat. Showing or hiding a native tab remounts the navigator (expo-router), so saving the first key or deleting it in Settings resets the tabs' stacks. Not worked around.
- iOS before 26 and Android: an item of our tab bar whose press opens the chat instead of navigating, never selected.
- The Android back button closes the chat like the arrow; the iOS keyboard lifts the footer (`KeyboardAvoidingView` with `padding`).

## States

| State                                          | What is drawn                                                                                            | i18n keys                                                                    |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Empty, a song is loaded                        | the now playing card, the song heading, subheading and the four suggestions (two Song, two Playlist)     | `aiChat:nowPlaying`, `song.*`, `tags.*`, `suggestions.*`, `placeholder.song` |
| Empty, nothing loaded                          | the general heading, subheading and four suggestions (three Playlist, one Music)                         | `aiChat:general.*`, `tags.*`, `suggestions.*`, `placeholder.general`         |
| Typing                                         | the typing dots in an AI bubble, labelled; the field and its send button off                             | `aiChat:typing`                                                              |
| Answer                                         | the AI's text in a bubble, as plain text: no links, markup or detection                                  | none (the AI's text)                                                         |
| Playlist card (found at least one)             | the card of Layout; Reproducir plays the found songs under the unsaved `ai` source                       | `aiChat:playlist.intro`, `playlist.meta`, `playlist.play`, `playlist.save`   |
| Saving                                         | Guardar busy and disabled                                                                                | none                                                                         |
| Saved                                          | "Guardada", disabled                                                                                     | `aiChat:playlist.saved`                                                      |
| Save failed (error with retry)                 | the generic error under the buttons and Guardar enabled again                                            | `common:error.generic`                                                       |
| Playlist, none found (expected empty)          | an AI message and no card, no retry                                                                      | `aiChat:playlist.none`                                                       |
| Playlist, rate limited                         | an AI message and no retry (a retry would fail and spend the user's quota)                               | `aiChat:playlist.rateLimited`                                                |
| Playlist, could not resolve (error with retry) | "I couldn't answer. Try again." and a Retry link that resolves the same songs again, never asking the AI | `aiChat:unanswered`, `common:retry`                                          |
| Refusal                                        | "I can only talk about music."                                                                           | `aiChat:refusal`                                                             |
| Invalid reply (error with retry)               | "I couldn't put it together. Try again." and a Retry link that sends the same message again              | `aiChat:invalid`, `common:retry`                                             |
| Could not answer (error with retry)            | "I couldn't answer. Try again." (timeout, network, 429, 5xx, storage) and a Retry link                   | `aiChat:unanswered`, `common:retry`                                          |
| Key rejected (or no key)                       | "Your API key no longer works. Check it in Settings."                                                    | `aiChat:keyRejected`                                                         |

The AI's error text and its body are never shown; each failure maps to one of the lines above.

## Data

One Beatly route is called, without a query: `POST /ai/resolve-tracks` (`{tracks: [{artist, title}]}`, answers `{found, not_found}`; `Cache-Control: no-store`, so nothing is cached; `rate_limited` is mapped, any other failure is the generic could not answer line). Saving a playlist is the mutation `useSaveAiPlaylist`: `POST /playlists` with `{title, is_public: false, source: "ai", cover, tracks}` (the found songs in order, one request), which refetches the library and the playlists and marks the new playlist's cover as seen. The screen also calls `core.aiChat.ask` (ADR 039 (b)), which sends the question straight to the chosen AI with the user's key and returns a validated reply or a typed outcome. Nothing is cached and no query hook is used: the messages live in the state of `useAiChatSession` and are gone when the chat closes. The history sent is the last ten messages that got a reply; the track now playing goes with the newest message only, as data. A message is at most 500 characters.

## Navigation

Opened from the track menu's first item (`track-menu.md`), the chat is about that song: the song is fixed for the session (the one the user chose, not what is playing), sent as the context with the newest message as the tab's song is. The card says "About this song" (`aiChat:aboutThisSong`) instead of "Now playing" and draws the now playing bars only while that song is the loaded one; the heading is the song heading, the subheading is `song.subheadingMenu` ("Preguntame sobre esta canción, o pedime una playlist."), with the song's four suggestions and placeholder. From the player the player closes first. Opened by the tab it follows what is playing, as above.

Opened by the AI tab, which exists only while the chosen AI has a key that works. It is not a route: a root host draws it over everything, so the app behind scales with it. Closed with the arrow or the Android back button; it closes by itself if the key is removed. The route `/ai` only redirects to the home.

## i18n namespace

`aiChat`; `tabs:ai` for the tab; `common:retry`.

## Checked by hand

On a phone, with each AI's real key: a question about the song, an off-topic question (refusal), a playlist request (the found count, Reproducir, Guardar and the saved playlist in Home, Library, the picker and its own screen with "Beatly" and the cover), the open and close motion (and with Reduce Motion on), the keyboard over the footer, the tab hidden after deleting the key and shown after saving one, and on iOS 26+ the tab stacks resetting when the tab appears or goes away.
