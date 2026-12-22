# 044. Content has a soft press of its own

Why the rows and cards of songs, albums, playlists and artists do not use the
press of the controls.

## Context

`027-android-variants-follow-material-3.md` gives every pressable control the
Material 3 ripple on Android and leaves iOS with its fade to
`motion.pressOpacity` (0.7). Over content both are too noticeable: a list of
songs dimmed a whole row to 70%, and a card drew a ripple over its cover on
Android.

## Decision

- The rows and cards of songs, albums, playlists and artists (`TrackRow`,
  `MediaRow`, `MediaCard` and the pressable summary of `AiPlaylistCard`) use
  `pressFeedback`'s `soft` option: on both platforms no ripple, no clip and a
  fade to `motion.pressOpacitySoft` (0.88).
- `soft` is `MediaRow`'s default. A `MediaRow` that is not content (the New
  playlist row, the bug report rows) passes `press="control"` and keeps its
  previous press: the fade to `motion.pressOpacity` on both platforms.
- Every other control keeps the press of 027 and of `DESIGN.md`: buttons, the
  ones inside these rows and cards included, chips, tabs, menus, settings,
  onboarding and the mini player.
- This record supersedes the ripple of 027 on those rows and cards only.
- Rejected: lowering `motion.pressOpacity` for everything (it would weaken the
  press of the buttons too); keeping the ripple on the Android cards (one
  platform would still draw a different, stronger effect on the same content).

## Consequences

- The strength of the press on content is one token.
- A new row or card that draws a song, an album, a playlist or an artist uses
  `soft`; a new control does not.
