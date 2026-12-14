# 039. Early Beta AI: three AIs, one active, one set of rules

## Context

Issue 180 and ADR 038 put one AI, Claude, behind the user's own key. Issue 182 (Early Beta AI) lets the user choose between Claude (Anthropic), ChatGPT (OpenAI) and Gemini (Google), and builds the AI tab, the chat, the AI playlist covers, the saved AI playlist and the beta feedback on top of it. This record grows one section per group of the issue; this version holds what group a, Settings with several AIs, decided. The provider facts (URLs, headers, response shapes) come from `.claude/loop/ai-provider-docs-182.md`, read from each provider's official documentation on 2026-12-14; what that file marks as not found or summarized is parsed leniently and is a device check.

## Decision

### (a) Three AIs, one active

- **One interface, three implementations, all in `core` over the `http` port.** `AiProviderClient` (`services/aiProvider.ts`) has an id, the keys page URL, the recommended model and `listModels(key)`; `aiClaude.ts`, `aiOpenAi.ts` and `aiGemini.ts` implement it. There is no port and no adapter per AI: ADR 038 already rejected "the provider call in its own adapter: a second `fetch`", and an AI call uses no library. Screens never know which AI it is. The timed send (the race, the abort and the late rejection) is shared in `aiProvider.ts` and never logs the request, the URL's query, a header or the body.
- **Fixed URLs and headers**, constants in the code with no setting and no env value: Claude `GET https://api.anthropic.com/v1/models?limit=1000` with `x-api-key` and `anthropic-version`; ChatGPT `GET https://api.openai.com/v1/models` with `authorization: Bearer`; Gemini `GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000` with `x-goog-api-key`, the key never in the URL. Only the first page is read.
- **Status rule, unchanged from ADR 038 (b):** 200 is valid; 401 or 403 is invalid; anything else, a network error and a timeout are could-not-verify; nothing is saved unless valid. The body of an error is never read. A 200 body is parsed leniently with a zod schema (`domain/aiProviders.ts`); one that fails it lists no models, is logged by event name only and still saves, because the status decides.
- **The Anthropic version** is one constant, `ANTHROPIC_VERSION = "2026-10-21"` (the latest in the docs), for the models list and, later, the messages call. It supersedes ADR 038's `2023-06-01` and the keys page `https://console.anthropic.com/settings/keys`, which is now `https://platform.claude.com/keys/api-keys`. `temperature` is never sent to any AI: in that version it returns 400 and the newest Gemini models ignore it.
- **Storage.** The secure store holds one JSON record, `{"v":1,"provider","key"}`, written and read only by `services/aiKey.ts` through the unchanged `AiKeyStorePort`. A value that is not that JSON is issue 180's raw key and reads as a Claude key; a record with an unknown AI or an empty key reads as none. A key is never sent to an AI other than the one in its own record. The chosen AI and model are in the `storage` port, not secret, under `beatly-ai-selection`: `{"provider","model":{"id","name"}|null,"recommendedId"|null}`. The status is active only when a record exists and its AI is the chosen one.
- **Choosing another AI deletes the previous key at once**, on choosing, not on verifying the new key: `choose` removes the record from the secure store and then stores the choice with no model. Deferring it would keep a working key for an AI that is no longer the chosen one. If the removal fails nothing changes; if the removal succeeds and the choice cannot be written, the key is gone and the status reads none (never a key with the wrong AI). Choosing the AI already chosen does nothing.
- **Recommended model per AI**, constants from the docs read: `claude-sonnet-5-5`, `gpt-6.3-astra`, `gemini-4-hydrogen`. If the constant is not in the list the first model is the recommended one; with an empty list the constant is used with its id as its name. Saving a key stores the choice with the recommended model from the same response.
- **Text models.** Claude: every model that is not retired. Gemini: `supportedGenerationMethods` includes `generateContent`, the id is the name without `models/`. ChatGPT: no field tells text models apart, so one documented function, `isTextModel`, keeps ids that start with `gpt-` and have none of `audio`, `realtime`, `image`, `tts`, `transcribe`, `embedding`, `moderation`, `search`; it is a guess by construction and the one place to change. The recommended model is listed first, the rest in the order returned. Model rows show the name only and "Recomendado" on the recommended one; no provider returns a description to draw.
- **The key never appears** in an outcome, a log field, a thrown error, the query or mutation cache or global state, as in ADR 038 (d); only the last four characters leave `core`. The models list is asked of the AI itself through `useAiModels`, a query with no max-age (the AI sends no Beatly `Cache-Control`), so it is stale at once and no cache time is written in the hook.

This supersedes ADR 038 (a)'s single URL and version, ADR 038's "a second provider adds a provider id, its i18n name and its verifier" (done here) and ADR 038's "The AI provider is named" (f): the three AIs are named. The CLAUDE.md rules about the one HTTP caller list and the provider's name follow it.

## Pending

- Asking for Face ID or fingerprint before using, changing or deleting the key (moved from ADR 038's pending, still pending).
- A session that ends without the user pressing Log out keeps the key (unchanged from ADR 038).
- Device checks of what the docs only summarize: that Gemini accepts `x-goog-api-key` on the models list (a 400 would be could-not-verify), the ChatGPT text-model filter against a real list, and each AI's real key on the tester's own phone.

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
