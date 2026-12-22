# 042. The missing colors of AI playlists are asked for

Amends `030-cover-color-from-the-backend.md`, for AI playlists only.

## Context

The songs of a chat playlist come from `POST /ai/resolve-tracks`, often with `image.color` still
`null` because the backend has not computed it yet. The app keeps those songs as they came, in the
unsaved playlists store and in the queue built from them, so the player and the mini player stay
neutral for as long as they live. The playlist screen took its background from the first picture:
an unsaved AI playlist has none, and a saved one shows the AI cover, not that picture. ADR 030
rejected any refetch for a pending color.

## Decision

- About 1 s after a playlist is found, opened or played from its card, `core` asks
  `POST /images/colors` for the songs without a color, then only for the `pending` ones after 1, 2
  and 4 s: 4 requests at most per run. `unavailable` is not asked again in that run; a later opening
  or Play asks again, because the backend retries a failed download after 24 hours. Any failure ends
  the run, logged and drawn nowhere; the next opening asks again.
- It runs in a core service created once, not in a screen, because it outlives the chat and the
  playlist screen.
- A color that arrives reaches the unsaved playlists store (memory and table) and the playback
  queue, current track and seed included, without touching the engine.
- The background of a screen with an AI cover is that cover's color: the family's `wash` token,
  rotated by the cover's hue and adjusted to the dark theme on the client, with a copy of the
  backend's algorithm, because the backend never sees that drawing.
- Rejected:
  - Calling `resolve-tracks` again: it spends a quota of 20 per hour and searches again.
  - A TanStack query with an interval: it dies with the screen and cannot reach the store.
  - Taking the background from the first song: it is not the picture the screen shows.
  - Extracting colors on the device: what ADR 030 removed.

## Consequences

- At most 4 requests per run, one run per playlist at a time; a failure waits for the next
  opening.
- The adjustment is a copy: a change of the backend's algorithm or limits must be copied into
  `packages/ui`.
- Every queued track with the same picture and no color gets the color too.
- Every other response keeps the rules of ADR 030. The iOS 26+ mini player stays bare.
