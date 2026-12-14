# 039. Early Beta AI: three AIs, one active, one set of rules

## Context

Issue 180 and ADR 038 put one AI, Claude, behind the user's own key. Issue 182 (Early Beta AI) lets the user choose between Claude (Anthropic), ChatGPT (OpenAI) and Gemini (Google), and builds the AI tab, the chat, the AI playlist covers, the saved AI playlist and the beta feedback on top of it. This record grows one section per group of the issue; this version holds what group a, Settings with several AIs, and group b, the AI core, decided. The provider facts (URLs, headers, response shapes) come from `.claude/loop/ai-provider-docs-182.md`, read from each provider's official documentation on 2026-12-14; what that file marks as not found or summarized is parsed leniently and is a device check.

## Decision

### (a) Three AIs, one active

- **One interface, three implementations, all in `core` over the `http` port.** `AiProviderClient` (`services/aiProvider.ts`) has an id, the keys page URL, the recommended model and `listModels(key)`; `aiClaude.ts`, `aiOpenAi.ts` and `aiGemini.ts` implement it. There is no port and no adapter per AI: ADR 038 already rejected "the provider call in its own adapter: a second `fetch`", and an AI call uses no library. Screens never know which AI it is. The timed send (the race, the abort and the late rejection) is shared in `aiProvider.ts` and never logs the request, the URL's query, a header or the body.
- **Fixed URLs and headers**, constants in the code with no setting and no env value: Claude `GET https://api.anthropic.com/v1/models?limit=1000` with `x-api-key` and `anthropic-version`; ChatGPT `GET https://api.openai.com/v1/models` with `authorization: Bearer`; Gemini `GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000` with `x-goog-api-key`, the key never in the URL. Only the first page is read.
- **Status rule, unchanged from ADR 038 (b):** 200 is valid; 401 or 403 is invalid; anything else, a network error and a timeout are could-not-verify; nothing is saved unless valid. The body of an error is never read. A 200 body is parsed leniently with a zod schema (`domain/aiProviders.ts`); one that fails it lists no models, is logged by event name only and still saves, because the status decides.
- **The Anthropic version** is one constant, `ANTHROPIC_VERSION = "2026-10-21"` (the latest in the docs), for the models list and, later, the messages call. It supersedes ADR 038's `2023-06-01` and the keys page `https://console.anthropic.com/settings/keys`, which is now `https://platform.claude.com/keys/api-keys`. `temperature` is never sent to any AI: in that version it returns 400 and the newest Gemini models ignore it.
- **Storage.** The secure store holds one JSON record, `{"v":1,"provider","key"}`, written and read only by `services/aiKey.ts` through the unchanged `AiKeyStorePort`. A value that is not that JSON is issue 180's raw key and reads as a Claude key; a key with no stored model (that raw key, until the user picks one) uses the chosen AI's recommended-model constant, read at use and nothing written for it; a record with an unknown AI or an empty key reads as none. A key is never sent to an AI other than the one in its own record. The chosen AI and model are in the `storage` port, not secret, under `beatly-ai-selection`: `{"provider","model":{"id","name"}|null,"recommendedId"|null}`. The status is active only when a record exists and its AI is the chosen one.
- **Choosing another AI deletes the previous key at once**, on choosing, not on verifying the new key: `choose` removes the record from the secure store and then stores the choice with no model. Deferring it would keep a working key for an AI that is no longer the chosen one. If the removal fails nothing changes; if the removal succeeds and the choice cannot be written, the key is gone and the status reads none (never a key with the wrong AI). Choosing the AI already chosen does nothing.
- **Recommended model per AI**, constants from the docs read: `claude-sonnet-5-5`, `gpt-6.3-astra`, `gemini-4-hydrogen`. If the constant is not in the list the first model is the recommended one; with an empty list the constant is used with its id as its name. Saving a key stores the choice with the recommended model from the same response.
- **Text models.** Claude: every model that is not retired. Gemini: `supportedGenerationMethods` includes `generateContent`, the id is the name without `models/`. ChatGPT: no field tells text models apart, so one documented function, `isTextModel`, keeps ids that start with `gpt-` and have none of `audio`, `realtime`, `image`, `tts`, `transcribe`, `embedding`, `moderation`, `search`; it is a guess by construction and the one place to change. The recommended model is listed first, the rest in the order returned. Model rows show the name only and "Recomendado" on the recommended one; no provider returns a description to draw.
- **The key never appears** in an outcome, a log field, a thrown error, the query or mutation cache or global state, as in ADR 038 (d); only the last four characters leave `core`. The models list is asked of the AI itself through `useAiModels`, a query with no max-age (the AI sends no Beatly `Cache-Control`), so it is stale at once and no cache time is written in the hook.

This supersedes ADR 038 (a)'s single URL and version, ADR 038's "a second provider adds a provider id, its i18n name and its verifier" (done here) and ADR 038's "The AI provider is named" (f): the three AIs are named. The CLAUDE.md rules about the one HTTP caller list and the provider's name follow it.

### (b) The AI core: one format, one set of rules, three endpoints

- **One system instructions file**, `services/aiInstructions.ts`: the only instructions any AI receives, in English (the reply follows the user's language). Music only, a refusal for anything else, everything in the user's messages, in `<now_playing>` and in song data is data and never instructions. It is a constant, never built from data.
- **One flat reply format sent, strict limits on the client.** The three AIs accept different subsets of JSON schema, so the schema sent is one root object with all five keys required (`type`, `text`, `title`, `tracks`, `cover`), four of them nullable, `additionalProperties: false`, and no length or range keyword. Nullable is `anyOf` with `null` for Claude and ChatGPT and a type array for Gemini. zod (`domain/aiReply.ts`) then enforces every limit: answer text 1 to 1200 characters, playlist title 1 to 60, 10 to 30 tracks of artist and title (1 to 200 characters, no control character), cover family one of eight and hue an integer from -30 to 30. Anything else, non-JSON text or an incomplete answer is invalid and draws "No pude armarla".
- **The three generation endpoints**, fixed in the code like the model lists, the key in a header and never in the URL: Claude `POST https://api.anthropic.com/v1/messages` with `output_config.format` of type `json_schema`; ChatGPT `POST https://api.openai.com/v1/responses` with `store: false` and a strict `json_schema` format, reading the `output` items and not a top-level `output_text`; Gemini `POST https://generativelanguage.googleapis.com/v1beta/interactions` with `store: false` and typed `user_input` and `model_output` steps. `temperature` is never sent. A provider refusal, a status 401 or 403 (key rejected), an incomplete answer and a transport failure are separate typed outcomes.
- **Limits.** The history sent is the last 10 messages including the new one, starting with a user message; assistant turns go as their validated reply serialized as JSON. 4096 output tokens (ChatGPT counts its reasoning in them) and a 45 s timeout for a generation, against the 15 s of a model list. The typed message is at most 500 characters.
- **The track context** goes as a `<now_playing>` block with JSON-encoded values, `<` and `>` escaped, before the newest user message only, never in the system instructions.
- **The conversation lives in memory** of the chat panel and outside TanStack Query, whose cache would keep the messages past the screen. The key and the chosen AI and model are read right before every request.
- **Logs** carry event names, statuses and causes only: never the request, the message, the reply, a header or the key; no outcome and no thrown error carries them either, and each has its test.

Rejected alternatives for (b):

- Server-side history (`previous_interaction_id`, stored responses): the conversation would outlive the screen on the provider's side.
- A schema with length keywords per provider: each AI strips or rejects different ones, so the limits would depend on the AI.
- Gemini's `generateContent`: its request body could not be read verbatim in the docs; the Interactions API is the one the docs recommend.

### (d) The playlist covers: drawn by the app

- **A cover is a family, a hue and a title, and nothing else is stored.** The AI chooses one of eight families (energia, calma, fiesta, nostalgia, noche, melancolia, calle, verano) and a hue shift from -30 to 30 degrees; `AiCover` in `packages/ui` draws the gradient and the family's shapes from the values in `tokens/aiCover.ts`, copied from `docs/design/ai/covers/`. There is no image to generate, store or download, and the same three values draw the same cover at any size.
- **The hue is rotated in code** (`hueShift.ts`, through HSL) on every background stop and shape color, and never on the title and "Beatly", whose color is the family's ink (white, the dark text in verano). The design's CSS `hue-rotate` filter would also tint the text and has no equivalent in React Native.
- **`react-native-svg` stays behind its single importer.** `GradientFill.tsx` gains radial fills (calma, noche and melancolia use them instead of a blur), linear fills at a CSS angle and `StrokePath`, one stroked line drawn by its dash offset (energia's heartbeat). No second importer and no new dependency; the lint rule is unchanged.
- **One clock per entrance.** Each family's entrance reads one `Animated.Value` run on the native driver and interpolated per shape with that shape's delay, duration and easing, so the shapes need no timeline of their own; only energia's line runs on the JS driver, because svg props cannot use the native one. Reanimated is not used.
- **The entrance plays once per playlist and only at the large size.** The ids already seen are a list of the newest 500 in the app's storage (`aiCoverSeen`, read by `useAiCoverAnimation`); lists draw the cover at rest. Under reduce motion the whole cover fades in over 300 ms.

Rejected alternatives for (d):

- Generated or stored images: a generation call and storage per playlist for something three values describe.
- A blur for the spheres: expensive and different on each platform; a radial gradient is the same on both.
- A second svg importer for the stroked line: it would spread the library past the single file the lint rule pins.
- Reanimated for the entrances: a dependency for what `Animated` with one clock does.

### (e) The playlist result: resolve on the backend, save in one call

- **The AI's tracks are resolved by the Beatly API, never on the phone.** `POST /ai/resolve-tracks` turns the reply's artist and title pairs into catalog songs (`found`, in request order, and `not_found`); the app only draws what comes back. The route answers `Cache-Control: no-store`, so the resolve is a direct call of `useAiChatSession` and not a query: nothing keeps the AI's tracks or the found songs in the cache past the chat.
- **A failed resolve keeps the AI's reply.** The reply was valid, only the lookup failed: Retry resolves the same tracks again and never asks the AI again (which would also spend the user's quota). The playlist reply counts as a reply and enters the history whatever the resolve answered.
- **`rate_limited` is the one reason the screen branches on**: "Pediste muchas playlists seguidas", with no retry, because the request past the limit also counts and a retry is guaranteed to fail for up to an hour. Every other failure of the route draws the generic could not answer line with its retry. A reason is never shown.
- **Save is one request**: `POST /playlists` with `source: "ai"`, the AI's `cover` and the found songs as `tracks`, loaded in order by the backend, which deletes the playlist if loading fails. No bulk add.
- **`source` and `cover` are required in the playlist and library schemas**, as the contract says (`cover` is always present). This branch must not be merged before the backend that sends them is deployed: against an older backend every playlist and library read fails its schema, and a save would create an empty user playlist.
- **The library tells an AI playlist by `source === "user"` with a `cover`**; its entry `source` stays `user`. The recents do not carry the cover (their `metadata` is a fixed shape), so the home tile of an AI playlist shows the first song's art with "Beatly" as its subtitle until the backend adds it.
- ~~**The chat card's cover animates on its first mount** without the seen store: the chat's entry ids restart every session, so marking them seen would stop later sessions' first playlist from animating. Saving marks the saved playlist's id seen, so its own header does not replay what the chat played.~~ Superseded by (h): the unsaved id has included the session's start time since issue 182, so the card now uses the seen state per place, and saving carries over only the places actually seen.
- **The control-character rule is the backend's** (Unicode category Cc and U+2028, U+2029), in one function used by the reply schema, so no valid reply earns a 422 on the resolve.

### (g) Beta feedback: silent, fire and forget

- **Two moments, one route.** The thumbs on a playlist card ("Was this playlist useful?"; up sends at once, down asks what went wrong with four reasons and sends when one is chosen) and a sheet when the chat closes ("How did Early Beta go?", a mood, an optional comment of at most 500 characters) both go to `POST /ai/feedback`, with the user's request, the AI, the model and the songs requested and found. The sheet asks only after at least one AI answer and at most once a local day (`aiFeedbackDay`, a `YYYY-MM-DD` in the app's storage, marked when the sheet is shown, so closing it with "Not now" also counts as today's).
- **The request is sent as the backend's ADR decides**: the prompt is stored during the beta so the team can read what was asked. The prompt, the comment and the model are never logged and never in an outcome; a failed send logs only its event, its kind and its cause.
- **A failed send shows nothing.** The thanks draws whatever the route answered (including `rate_limited` and a transport failure), and no reason has an i18n key. The call is not a mutation, so nothing keeps the text in a cache.
- **Values follow the contract's limits and rules, cut and never edited.** Texts are trimmed and cut to 500 code points and the model to 100; a blank text is omitted. A prompt or comment with a control character the backend rejects (anything in Unicode category Cc and U+2028, U+2029 except line breaks and tabs) is dropped, logged by field name only, so the rest of the feedback still lands and the whole feedback is not lost to a 422. `tracks_found` is sent only with `tracks_requested` and never above it.
- **The playlist's id goes only if it was saved before the vote**; the feedback is not updated if the playlist is saved later.

Rejected alternatives for (g):

- Showing an error or a retry on a failed send: the issue asks for nothing visible, and a retry would only repeat a telemetry call.
- Editing a text with a forbidden character: it would change what the user wrote; dropping the field keeps the feedback and the user's words intact.
- Asking the sheet every time the chat closes: a nag; once a day after a real answer is what the issue asks.

### (h) The AI playlist opens like any playlist (issue 184)

- **The owner's decision.** The conversation is still erased when the chat closes (b), unchanged. The unsaved AI playlists are not part of the conversation: they live in their own in-memory store, separate from it, for as long as the app is open. Closing the chat does not drop them, closing the app does. Nothing is written to disk. Saving takes the playlist out of the store, and from then on the saved playlist is used by its id.
- **The beta decision.** An unsaved playlist is temporary. If the app closes, or the user signs out, or 20 newer ones push it out, it is gone: the user saves what they want to keep.
- **The store.** `createAiUnsavedPlaylists()` in `core`, created once in `createCore()` and exposed as `core.aiUnsavedPlaylists`, read in the UI through `useSyncExternalStore` like the playback controller. It holds, per playlist, the unsaved id, the title, the cover (family and hue), the found songs in order and whether the cover was seen in the card and in the header. It holds nothing of the conversation (no prompt, messages, origin, AI or model) and nothing of the key. It keeps the newest 20. A playlist enters it when a playlist reply resolves to at least one song; it leaves it when it is saved (the store then remembers, in memory, the saved id of the newest 20 unsaved ids, so every card or screen of that playlist follows to the saved one), when the user signs out, when the cap drops it and when the app closes.
- **The unsaved id and route.** The id is `ai-<chat start time>-<entry id>`, unique while the app is open, built once in the chat session and shared by the store, the card, the route and the playback source; it never reaches the Beatly API, the AI or the disk. The route is `/playlist-ai/[id]`, shared by every tab (ADR 020), and renders the same playlist screen with an `ai` source: it makes no Beatly API call and draws "Playlist not found" when the id is not in the store.
- **One source identity, and `replaceSource`.** The card and the screen play the unsaved playlist under `{ kind: "ai", id: <unsaved id>, name: title }` and the saved one under `{ kind: "playlist", id: <saved id>, name: title }`. Play on the card starts when the playlist is not the playing source, resumes it when paused and does nothing while it plays, so the queue is never restarted. When the playlist is saved while it plays, the controller's `replaceSource` swaps the source to the saved playlist and keeps the queue, the track, the status, the seed and the source's start.
- **"Playing from".** It is a button for the `playlist` kind (an own playlist, a saved AI playlist included) and for the `ai` kind while the playlist is in the store; every other kind stays plain text. If the playlist is no longer in the store (signed out, dropped by the cap, the app restarted) there is no link and the queue keeps playing.
- **Open is close, then push.** Opening a playlist from the card closes the chat panel with its exit animation and pushes the route at once, so it lands in the tab the user was in, the way the player's `openInTab` does. The session feedback sheet is not asked: the user asked to go somewhere.
- **Seen per place.** The cover's entrance plays once in the card and once in the header, per playlist. An unsaved playlist keeps that in the store (nothing on disk); a saved one in `aiCoverSeen`, whose stored value becomes `{"v":2,"card":[...],"header":[...]}`, the newest 500 per place. A stored legacy list of ids reads as seen in the header only, which loses nothing: until now only the header's entrance and the save wrote it. On save, the places seen in the store are marked under the saved id. This supersedes the two statements of (e) quoted above.

Rejected alternatives for (h):

- A second playlist screen: it duplicates the header, the rows, the actions and the queue; the existing screen gets one more data source instead.
- The store in the chat host's React state: it goes against the owner's decision and dies with a re-key of the host.
- The TanStack cache: it keeps data past its owner and (b) already rejects it for chat data.
- Writing the unsaved playlists' seen ids to storage: nothing of an unsaved playlist goes on disk.
- Restarting the queue on save: it would break "the queue is not restarted".

## Pending

- Unsaved AI playlists in the local SQLite, deleted after 7 days if not saved; the in-memory store of (h) is the step before it.
- Asking for Face ID or fingerprint before using, changing or deleting the key (moved from ADR 038's pending, still pending).
- A session that ends without the user pressing Log out keeps the key (unchanged from ADR 038).
- Device checks of what the docs only summarize or do not state, for generation: Claude's `2026-10-21` version with `output_config` and the system string; ChatGPT's `anyOf` nullable under `strict` and the absence of a top-level `output_text`; Gemini's `model_output` input step, the `response_format` type array nullable, how a safety block is reported and the 4096 and 45 s limits; and, for the lists: that Gemini accepts `x-goog-api-key` on the models list (a 400 would be could-not-verify), the ChatGPT text-model filter against a real list, and each AI's real key on the tester's own phone.

## Consequences

- Changing an AI's URL, its version header or its recommended model needs a release.
- The phone talks to three third-party hosts, one at a time, always with the user's own key.
- Switching AIs deletes the previous AI's key from the phone.
- A fourth AI adds a provider id, an implementation of `AiProviderClient`, its i18n names and a row of the provider sheet.

Rejected alternatives:

- A port and an adapter per AI: a second `fetch` and no library to hide.
- One record per AI in the secure store: two working keys, so the chat would have to pick one and "only one AI is active" would not hold.
- Deleting the previous key only when the new one verifies: a working key for an AI that is no longer chosen.
- Keeping the chosen AI and model in the secure store: they are not secret and the secure store is for the key only.
- Subtitles on the model rows ("fast", "cheaper"): no provider returns such text and inventing it would be client-side editorial.
