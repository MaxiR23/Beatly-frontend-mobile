# Settings

The settings screen: today one section, Artificial intelligence, where the user chooses one of three AIs and adds the API key of their own for it.

## Purpose

Choose the AI (Claude by Anthropic, ChatGPT by OpenAI or Gemini by Google), add, change and delete the user's own API key for it, and choose the model. The key is checked against the chosen AI before it is saved, is kept encrypted on this phone only and never reaches the Beatly API. Only one AI is active: choosing another one deletes the previous AI's key from this phone. The decisions are in ADR 038 and ADR 039.

## Layout

Token names only.

- Screen: `color.surface.base`, the same header as Profile (an `IconButton` `back`, a `typography.title` title, `layout.gutter` sides, `spacing.xs` gap, `spacing.sm` vertical), then a scroll with `layout.gutter` sides, `spacing.xl` between the parts, clear of the tab bar, taps on its buttons and link kept while the keyboard is up.
- Section title: `typography.label` (small, bold, uppercase) in `color.text.secondary`. The explaining line is `typography.body` in `color.text.primary`, shown with no key, while verifying and when not valid; not when active.
- Card (`color.surface.raised`, `spacing.lg` between its parts): the Provider row (a pressable row, `layout.controlHeight` tall: the `typography.body` caption at the start, the chosen AI's name in `color.text.secondary` at the end with a `chevronRight` `Icon` at `icon.size.sm` in `color.text.tertiary`; it opens the AI sheet), a divider of `border.width` in `color.surface.border`, then the field (`Input`: secure entry, no autocorrect, autocomplete off, `textContentType` none, a placeholder, no reveal button; not editable while verifying; the error color on its border when not valid). The not-valid and could-not-verify messages are an `ErrorText` with the alert glyph under the field, in the same place and style.
- Active card: after the divider, the Model row (the same shape as the Provider row: the `typography.body` caption, under it `settings:ai.recommended` in `typography.meta` tone `ai` (`color.ai.label`) when the chosen model is the recommended one, the model's name at the end and the chevron; it opens the model sheet), another divider, then the `typography.label` caption over the masked key in `typography.body`, and at the end a `check` `Icon` (`icon.size.sm`) with the Active label in `typography.rowTitle`, both in `color.status.success`.
- Notice (no key only): a `lock` `Icon` (`icon.size.sm`, `color.text.secondary`) and a `typography.meta` line in `color.text.secondary`, `spacing.sm` apart, under the card.
- Save key: a `Button` of variant `primary` and shape `field`, full width; while verifying it is disabled with its spinner and the verifying text.
- How do I get a key?: a `Link` in `color.text.secondary`, centered, shown with no key, when not valid, when it could not verify and after a storage failure (the same place and style as those messages), hidden while verifying and with an active key.
- Active buttons: Change key (`secondary`) and Delete key (`destructive`: `color.status.error` text and border), shape `field`, equal width side by side, `spacing.md` apart.
- What you can do (active only): after the buttons, a flat block (no card, no fill, not pressable): a `typography.label` title in `color.text.secondary`, two rows of an `Icon` at `icon.size.md` in `color.text.secondary` (`listMusic`, `circleHelp`) and a `typography.rowTitle` title over a `typography.meta` subtitle in `color.text.secondary`, `layout.gap` and `spacing.xxs` apart, and a closing `typography.meta` line in `color.text.secondary`.
- The AI sheet (`ProviderSheet`, a `Sheet`): a `typography.subtitle` title and a `typography.meta` subtitle in `color.text.secondary`, one `ChoiceRow` per AI (its name, its company as the subtitle, no logo, a check on the chosen one), and a `typography.meta` foot notice in `color.text.secondary` that switching asks for that AI's key and deletes the previous one from this phone. Choosing another AI closes the sheet.
- The model sheet (`ModelSheet`, a `Sheet`): the same header, the text models the key enables as `ChoiceRow`s in a scroll (the recommended one first with a `Badge` "Recommended" of tone `ai`, a check on the chosen one), and the foot line that every model gets the same rules. Rows show the model's name only: no provider returns a description, so none is drawn (a difference from the design, which has subtitles such as "Fast and good for music").
- AI history (below the key section and the What you can do block, in one `spacing.md`-gap group, `testID` `settings-ai-history`): a `Card` holding a row of the Provider row's shape (`layout.controlHeight` tall, `typography.body`): the title "AI history" at the start and, at the end, the count and the space ("12 conversations · 340 KB", `typography.body` in `color.text.secondary`) or "No conversations yet"; nothing at the end while loading. A failed read draws, inside the card, the generic `ErrorText` and a Retry `Link`. With at least one conversation, under the card, Delete history (`Button` `destructive`, shape `field`, full width); a failed delete draws the generic `ErrorText` under it. No new token, component or glyph.
- The Settings row of the account sheet: an `ActionRow` with the `settings` glyph and a chevron, the last one before Log out.

The design is the owner's, given as text; nothing here is guessed. It adds to `packages/ui`: the `ChoiceRow`, the `ai` tone (`color.ai.label`), `layout.choiceRowHeight`, the `destructive` Button variant, a Button `loadingLabel`, an ErrorText `icon`, an Input `disabled` and `errorIcon`, a Link `tone`, an ActionRow `chevron`, and the `lock`, `settings`, `listMusic` and `circleHelp` glyphs.

## Platform differences

From the components: the Android `Input` is the Material 3 outlined field (ADR 027), the back glyph is an arrow on Android and the chevron on iOS, and the delete confirmation is the native `Alert`.

## States

| State                   | What is drawn                                                                                                                | i18n keys                                                                                                                                               |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading the status      | `LoadingState`                                                                                                               | `common:loading`                                                                                                                                        |
| Status read failed      | `FailureState` (cause from `queryFailure`); retry reads again                                                                | `common:error.{offline,slow,server}.{title,body}`, `common:retry`                                                                                       |
| No key (expected empty) | the field and Save key, enabled; a value, not an error                                                                       | `settings:ai.*`                                                                                                                                         |
| Verifying               | the field not editable, Save key disabled with its spinner and `settings:ai.verifying`, no link                              | `settings:ai.save`                                                                                                                                      |
| Active                  | `•••• •••• NNNN` (only the last four characters), the check and Active, Change key, Delete key and the What you can do block | `settings:ai.keyEnding`, `settings:ai.keyEndingLabel`, `settings:ai.active`, `settings:ai.change`, `settings:ai.delete`, `settings:ai.capabilities.*`   |
| Not valid               | the field outlined in the error color with its message under it, announced; nothing is saved                                 | `settings:ai.invalid`                                                                                                                                   |
| Could not verify        | an `ErrorText` under the field, inside the card, the field not red; nothing is saved                                         | `settings:ai.unverified`                                                                                                                                |
| Storage failure         | an `ErrorText` with the generic error, under the field, inside the card, or under the buttons for a failed deletion          | `common:error.generic`                                                                                                                                  |
| Deleting                | the native dialog, then Delete key with its spinner                                                                          | `settings:ai.confirmDelete.*`                                                                                                                           |
| AI sheet                | three rows, the chosen one checked; a failure removing the key draws the generic error and keeps the sheet open              | `settings:ai.providerSheet.*`, `settings:ai.providers.*`, `settings:ai.companies.*`, `common:error.generic`                                             |
| History: loading        | the title with no value at the end, no Delete button                                                                         | `settings:ai.history.title`                                                                                                                             |
| History: with data      | the count and the space ("12 conversations · 340 KB", KB below 1 MiB, MB from it) and Delete history                         | `settings:ai.history.summary`, `settings:ai.history.sizeKb`, `settings:ai.history.sizeMb`, `settings:ai.history.rowLabel`, `settings:ai.history.delete` |
| History: empty          | "No conversations yet" (a value, not an error) and no Delete button                                                          | `settings:ai.history.empty`                                                                                                                             |
| History: read failed    | the generic error and a Retry link that reads again                                                                          | `common:error.generic`, `common:retry`                                                                                                                  |
| History: delete confirm | the native dialog with Cancel and Delete; Cancel deletes nothing                                                             | `settings:ai.history.confirmDelete.*`                                                                                                                   |
| History: delete failed  | the generic error under Delete history; the row keeps its value                                                              | `common:error.generic`                                                                                                                                  |
| Model sheet: loading    | `LoadingState`                                                                                                               | `common:loading`                                                                                                                                        |
| Model sheet: list       | the models, the recommended first and badged, the chosen one checked                                                         | `settings:ai.modelSheet.*`, `settings:ai.recommended`                                                                                                   |
| Model sheet: empty      | a message that the key enables no text models (a value, not an error)                                                        | `settings:ai.modelSheet.empty`                                                                                                                          |
| Model sheet: invalid    | the not-valid message when the AI no longer accepts the key                                                                  | `settings:ai.invalid`                                                                                                                                   |
| Model sheet: error      | `FailureState` with retry when the AI cannot be reached                                                                      | `common:error.{offline,slow,server}.{title,body}`, `common:retry`                                                                                       |

## Data

No Beatly API route. Nothing is paginated.

- The key check and the model list, one request per AI through the `http` port, from `core` (`services/aiKey.ts` over `aiClaude.ts`, `aiOpenAi.ts`, `aiGemini.ts`), never with the session token, with the default timeout: Claude `GET https://api.anthropic.com/v1/models?limit=1000` (`x-api-key`, `anthropic-version`), ChatGPT `GET https://api.openai.com/v1/models` (bearer), Gemini `GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000` (`x-goog-api-key`, never in the URL). None answers the `{ok, reason}` envelope, so the screen branches on the HTTP status: 200 is valid; 401 and 403 are not valid; any other status, a network error and a timeout are could not verify. A 200 body is read leniently with a zod schema (`domain/aiProviders.ts`) only for the model list; one that does not fit lists no models and the key still saves. Only the first page is read. There is no `Cache-Control`: the models query has no max-age, so it is stale at once; a check is never cached.
- The chosen AI and model: the `storage` port, key `beatly-ai-selection`, `{provider, model, recommendedId}`. The secure store holds only the key's record, `{v, provider, key}`; a raw key stored by the previous version reads as a Claude key that uses the AI's recommended model until the user picks one (nothing is written for it).
- Choosing another AI removes the stored key from the secure store first, then stores the choice with no model.
- The status: read from the device's secure store and storage, with no HTTP response, no `Cache-Control` and the default stale time. It holds only the chosen AI, none or the last four characters, and the model.
- The AI history: `core.aiHistory.usage` (the conversations with at least one message and the UTF-8 bytes of every text column of the three AI tables) and `core.aiHistory.clear` (the conversations, the messages with their playlist votes and the unsaved AI playlists, in one transaction), through `useAiHistoryUsage` and `useClearAiHistory`. Local data on the phone's database: no HTTP response, no `Cache-Control` and the default stale time; deleting invalidates the usage. Logging out and a session that ends clear the same rows (`SessionProvider`).
- Saving is not a TanStack mutation (a mutation keeps its variables, the key, in the cache): `useSaveAiKey` keeps only the pending flag, the outcome and the attempt's time.

## Sign out

Log out removes the AI key from the secure store once the sign out has succeeded (`useSignOut`, next to the recent searches), and drops its cached status. If the removal fails the sign out still completes and the failure is logged without the key. A session that ends on its own does not clear it.

## Navigation

`/settings`, in the shared tab stack (ADR 020). Reached from the Settings row of the account sheet (`home.md`, `explore.md`). Back returns to the screen it came from; opened by a cold deep link with nothing to go back to, it goes home. How do I get a key? opens the chosen AI's keys page in the system browser.

## i18n namespace

`settings` (its `ai.providers`, `ai.companies`, `ai.providerSheet`, `ai.modelSheet`, `ai.model` and `ai.recommended` keys are the several AIs'), and `common` for `account.settings`, `loading`, `error.*` and `retry`.

## Checked by hand

- The iOS Keychain and the Android Keystore with the real options: the key is unreadable while the device is locked and is not carried by an iCloud or device-to-device restore; the Android backup rules in the merged manifest after prebuild.
- Each AI's real answers, on the tester's own phone only: a fake key gives Not valid, airplane mode gives the could-not-verify message, a real key of Claude, ChatGPT and Gemini gives Active with its recommended model, and the model sheet lists that key's text models.
- That Gemini accepts the key in `x-goog-api-key` on the models list (a 400 would draw could-not-verify), and the ChatGPT text-model filter (`isTextModel`) against a real list.
- Choosing another AI: the previous key is gone (the Empty state asks for the new AI's key), and the Anthropic version header `2026-10-21` is accepted by the models list.
- The keys page opening in the system browser.
- The iOS keyboard showing no suggestions for the field and Android's keyboard not learning the key.
- VoiceOver and TalkBack reading the Not valid error, the masked key as "API key ending in ..." and the What you can do block as one non-actionable element.
- Signing out, then signing in with another account: Settings shows no key and no AI history.
- On iOS and Android: a conversation survives a real app kill and a cold start (the phone's SQLite through `expo-sqlite`), the space shown after a real conversation is plausible, the Settings row's look, Delete history with its native dialog, and the New conversation button's place in the chat header with the title still centered.
