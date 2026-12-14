# 038. The user's own AI key stays on the device and is verified against the AI provider

## Context

The first AI feature uses the user's own Claude (Anthropic) key, typed in the settings screen (issue 180). The key must never reach the backend or Supabase. The AI provider's API does not speak the `{ok, reason}` envelope. The repo allowed two callers of the `http` port (the HTTP client and the stream resolver, ADR 021), and one file, the auth adapter, imported `expo-secure-store`.

## Decision

- (a) The app calls `GET https://api.anthropic.com/v1/models` directly from `core` (`services/aiKey.ts`) through the `http` port, the third caller after the client and the stream resolver. Headers are `x-api-key` and `anthropic-version: 2023-06-01`, with the default timeout, and never the session token. The URLs are constants in the code, with no setting and no env value.
- (b) Status mapping: 200 is valid; 401 or 403 is invalid; anything else, a network error and a timeout are could-not-verify. In both non-valid cases nothing is saved. The response body is never read.
- (c) Storage:
  - The `aiKey` port, implemented by `adapters/secureStore.ts`, which holds only the AI key's store. `expo-secure-store` has two importers among the adapters, `auth.ts` (the session, untouched) and `secureStore.ts` (the AI key), pinned by a lint block over `adapters/`.
  - Storage key `beatly-ai-api-key` and keychain service `beatly-ai-key`, separate from the session's `beatly-session`.
  - `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, no `requireAuthentication`.
  - The `expo-secure-store` config plugin with `configureAndroidBackup: true` and `faceIDPermission: false`.
- (d) The key never appears in an outcome, a log field, a thrown error, the query or mutation cache or global state. Only the last four characters leave `core`. Saving is not a TanStack mutation, because a mutation keeps its variables in the `MutationCache`. The field is cleared once the key is saved.
- (e) `core` exposes no function that returns the stored key. A future feature reads it through the port right before its own request.
- (f) The AI provider is named. ADR 011's rule stays about the catalog and stream provider.
- (g) The keys page opens with React Native's `Linking.openURL`.

- (h) Signing out removes the key from the secure store, after the sign out has succeeded (in `useSignOut`, next to the recent searches): the next account on the same phone starts with none. If the removal fails, the sign out still completes; the service logs `ai_key.write` without the key and the cached status is dropped.

Pending, to be decided before the first feature that spends the key:

- Asking for Face ID or fingerprint, depending on the phone, before using, changing or deleting the key.
- The key is removed only when the user presses Log out. A session that expires or is revoked does not remove it, and the key stays on the device for the next sign in. This is a known limit.

This supersedes, for this request only: ADR 021's "The resolver is the one caller of the `http` port besides the HTTP client"; ADR 007's "every other byte goes through the backend API"; and ADR 011's (as already corrected by 021) "the client talks to ... nothing else".

## Consequences

- Changing AI providers or the version header needs a release.
- The phone talks to a second third-party host.
- The session also stops going into Android backups. On restore it was unreadable anyway: the keystore key is not restored.
- A second provider adds a provider id, its i18n name and its verifier. Screens do not change.
- A session that ends without the user pressing Log out (an expired or revoked session) does not clear the key.

Rejected alternatives:

- Storing or proxying the key in the backend: the key would leave the phone.
- AsyncStorage: plain text.
- A generic secure-storage port: any service could read any item.
- The provider call in its own adapter: a second `fetch`.
- Reusing the auth adapter's store for the AI key: the session and the key would share one adapter and its keychain service; a second adapter file with its own storage key and keychain service keeps them apart (decision (c)).
- `useMutation` for saving: it keeps the key in its variables.
