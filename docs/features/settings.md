# Settings

The settings screen: today one section, Artificial intelligence, where the user adds the API key of their own AI provider.

## Purpose

Add, change and delete the user's own AI API key (Claude, by Anthropic). The key is checked against the provider before it is saved, is kept encrypted on this phone only and never reaches the Beatly API. Nothing uses the key yet: no AI feature is built here. The decisions are in ADR 038.

## Layout

Token names only.

- Screen: `color.surface.base`, the same header as Profile (an `IconButton` `back`, a `typography.title` title, `layout.gutter` sides, `spacing.xs` gap, `spacing.sm` vertical), then a scroll with `layout.gutter` sides, `spacing.xl` between the parts, clear of the tab bar, taps on its buttons and link kept while the keyboard is up.
- Section title: `typography.label` (small, bold, uppercase) in `color.text.secondary`. The explaining line is `typography.body` in `color.text.primary`, shown with no key, while verifying and when not valid; not when active.
- Card (`color.surface.raised`, `spacing.lg` between its parts): the Provider row (`typography.body` caption at the start, the value in `color.text.secondary` at the end, no chevron, not pressable), a divider of `border.width` in `color.surface.border`, then the field (`Input`: secure entry, no autocorrect, autocomplete off, `textContentType` none, a placeholder, no reveal button; not editable while verifying; the error color on its border when not valid). The not-valid and could-not-verify messages are an `ErrorText` with the alert glyph under the field, in the same place and style.
- Active card: after the divider, the `typography.label` caption over the masked key in `typography.body`, and at the end a `check` `Icon` (`icon.size.sm`) with the Active label in `typography.rowTitle`, both in `color.status.success`.
- Notice (no key only): a `lock` `Icon` (`icon.size.sm`, `color.text.secondary`) and a `typography.meta` line in `color.text.secondary`, `spacing.sm` apart, under the card.
- Save key: a `Button` of variant `primary` and shape `field`, full width; while verifying it is disabled with its spinner and the verifying text.
- How do I get a key?: a `Link` in `color.text.secondary`, centered, shown with no key, when not valid, when it could not verify and after a storage failure (the same place and style as those messages), hidden while verifying and with an active key.
- Active buttons: Change key (`secondary`) and Delete key (`destructive`: `color.status.error` text and border), shape `field`, equal width side by side, `spacing.md` apart.
- What you can do (active only): after the buttons, a flat block (no card, no fill, not pressable): a `typography.label` title in `color.text.secondary`, two rows of an `Icon` at `icon.size.md` in `color.text.secondary` (`listMusic`, `circleHelp`) and a `typography.rowTitle` title over a `typography.meta` subtitle in `color.text.secondary`, `layout.gap` and `spacing.xxs` apart, and a closing `typography.meta` line in `color.text.secondary`.
- The Settings row of the account sheet: an `ActionRow` with the `settings` glyph and a chevron, the last one before Log out.

The design is the owner's, given as text; nothing here is guessed. It adds to `packages/ui`: the `destructive` Button variant, a Button `loadingLabel`, an ErrorText `icon`, an Input `disabled` and `errorIcon`, a Link `tone`, an ActionRow `chevron`, and the `lock`, `settings`, `listMusic` and `circleHelp` glyphs.

## Platform differences

From the components: the Android `Input` is the Material 3 outlined field (ADR 027), the back glyph is an arrow on Android and the chevron on iOS, and the delete confirmation is the native `Alert`.

## States

| State                   | What is drawn                                                                                                                | i18n keys                                                                                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading the status      | `LoadingState`                                                                                                               | `common:loading`                                                                                                                                      |
| Status read failed      | `FailureState` (cause from `queryFailure`); retry reads again                                                                | `common:error.{offline,slow,server}.{title,body}`, `common:retry`                                                                                     |
| No key (expected empty) | the field and Save key, enabled; a value, not an error                                                                       | `settings:ai.*`                                                                                                                                       |
| Verifying               | the field not editable, Save key disabled with its spinner and `settings:ai.verifying`, no link                              | `settings:ai.save`                                                                                                                                    |
| Active                  | `•••• •••• NNNN` (only the last four characters), the check and Active, Change key, Delete key and the What you can do block | `settings:ai.keyEnding`, `settings:ai.keyEndingLabel`, `settings:ai.active`, `settings:ai.change`, `settings:ai.delete`, `settings:ai.capabilities.*` |
| Not valid               | the field outlined in the error color with its message under it, announced; nothing is saved                                 | `settings:ai.invalid`                                                                                                                                 |
| Could not verify        | an `ErrorText` under the field, inside the card, the field not red; nothing is saved                                         | `settings:ai.unverified`                                                                                                                              |
| Storage failure         | an `ErrorText` with the generic error, under the field, inside the card, or under the buttons for a failed deletion          | `common:error.generic`                                                                                                                                |
| Deleting                | the native dialog, then Delete key with its spinner                                                                          | `settings:ai.confirmDelete.*`                                                                                                                         |

## Data

No Beatly API route. Nothing is paginated.

- The key check: `GET https://api.anthropic.com/v1/models` through the `http` port, from `core` (`services/aiKey.ts`), with `x-api-key` and `anthropic-version`, never the session token, with the default timeout. It does not answer the `{ok, reason}` envelope, so the screen branches on the HTTP status: 200 is valid; 401 and 403 are not valid; any other status, a network error and a timeout are could not verify. The body is never read, so there is no schema. There is no `Cache-Control` and no cache: a check is never cached.
- The status: read from the device's secure store through the `aiKey` port, with no HTTP response, no `Cache-Control` and the default stale time. It holds only none or the last four characters.
- Saving is not a TanStack mutation (a mutation keeps its variables, the key, in the cache): `useSaveAiKey` keeps only the pending flag, the outcome and the attempt's time.

## Sign out

Log out removes the AI key from the secure store once the sign out has succeeded (`useSignOut`, next to the recent searches), and drops its cached status. If the removal fails the sign out still completes and the failure is logged without the key. A session that ends on its own does not clear it.

## Navigation

`/settings`, in the shared tab stack (ADR 020). Reached from the Settings row of the account sheet (`home.md`, `explore.md`). Back returns to the screen it came from; opened by a cold deep link with nothing to go back to, it goes home. How do I get a key? opens the provider's keys page in the system browser.

## i18n namespace

`settings`, and `common` for `account.settings`, `loading`, `error.*` and `retry`.

## Checked by hand

- The iOS Keychain and the Android Keystore with the real options: the key is unreadable while the device is locked and is not carried by an iCloud or device-to-device restore; the Android backup rules in the merged manifest after prebuild.
- The real provider's answers: a fake key gives Not valid, airplane mode gives the could-not-verify message, a real key, on the tester's own phone only, gives Active.
- The keys page opening in the system browser.
- The iOS keyboard showing no suggestions for the field and Android's keyboard not learning the key.
- VoiceOver and TalkBack reading the Not valid error, the masked key as "API key ending in ..." and the What you can do block as one non-actionable element.
- Signing out, then signing in with another account: Settings shows no key.
