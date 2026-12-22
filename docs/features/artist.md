# Artist

An artist's popular songs, albums, singles and EPs, and similar artists, on the detail screen base.

## Purpose

Show an artist: a full-width image with the name over it, its popular songs, its albums, its
singles and EPs, and similar artists. Albums and singles push the album; a similar artist pushes
another artist in the same tab. Pressing a popular song with a `track_id` plays the popular songs from it (`player.md`); a song without one is unavailable: not pressable, without menu, announced as `artist:trackUnavailable`, and never enters the queue, so next, previous and shuffle skip it; a song skipped as unavailable on this device (`player.md`) is drawn the same way. Every playable popular song ends with a more button that opens the track menu (`track-menu.md`).

A star at the top right saves the artist as a favorite, or removes it (`POST /library` with `kind: "artist"`, `DELETE /library/artist/{id}`). It flips at once, with a brief notice (added, removed, or the generic error if the request fails, in which case the star rolls back). The saved artists show in the library (`library.md`).

## Layout

- Collapse: the header collapses into the top bar on scroll (`DESIGN.md`, "Detail screen base"): the image hero has no cover to scale, and the bar is always neutral (`color.surface.base`) because the artist has no dominant color. On iOS the floating back stays fixed and the bar is a strip with no back of its own, reaching from the top edge to `spacing.sm` past `spacing.xs` under the back's bottom edge, with no background: the base surface and a light shade, both fading to transparent at its bottom edge (no dominant color). Under the strip the content is blurred slightly (`blur.detailStrip`), full at the top and fading to zero at the strip's bottom edge, appearing with the strip (`DESIGN.md`, "Detail screen base").
- Entry: the content enters in a top-down cascade (`DESIGN.md`, "Detail screen base"): the image, the name, the popular title, the first 3 songs, then the other songs on screen with the carousels after them, `motion.detailCascade.*`. The songs are rows of the base; the carousels its slot after the rows. At once when the artist arrives, after the navigation transition when it was cached. Nothing moves under reduce motion.

Everything is drawn by `DetailScreen` (`DESIGN.md`, "Detail screen base"), except the body:

- Hero: the image variant (`image.large`, over `image.medium` while it loads), full width at `layout.heroImageRatio` on `color.surface.card`, faded into
  `color.surface.base`, the name over it in `typography.display`.
- Popular songs: rows of the base with no space between them, under a `SectionTitle` (`typography.section`, `layout.gutter` on
  the sides, `spacing.md` under it); one `MediaRow` per song in API order, a `layout.rowCover` cover (`small`), the title in
  `typography.rowTitle`, the album in `typography.meta`. A song without `track_id` draws in
  `color.text.disabled`.
- Albums, singles and EPs, similar artists: a `Carousel` each, a card `layout.carouselCard` wide;
  square covers with `radius.sm`, round for similar artists, all at `medium`. The album subtitle is the year; the
  single subtitle is the kind and the year, each omitted when the API sends none.
- Virtualization: the songs are rows of the base's `FlatList` (`DESIGN.md`, "Detail screen base"), so a long popular list is virtualized: rows past the initial window render on scroll, already at rest, and the carousels (the slot after the rows) mount from the first render below a spacer. A fast scroll on a very long list is checked on device for blank rows.
- Sections are `spacing.xl` apart (the carousels `spacing.xl` after the last song, right under the hero when there are no songs), and each empty one is hidden. The bottom clears the floating tab
  bar with `useTabBarClearance` (the bar's clearance, plus the mini player's when a track is loaded).

- Favorite star: the detail base's trailing toggle (`DESIGN.md`, "Detail screen base"), an `IconButton` `star` in `GlassSurface` `circle`, `layout.controlHeight`, `layout.gutter` from the edge, outlined when not saved and filled when saved; on a tap it pops from `motion.enterScale` back to full size with `motion.spring`, none under reduce motion. Disabled while the saved state loads or fails. The notice is a floating `Notice` `layout.gutter` from the sides and `spacing.md` above the tab bar clearance, for `motion.duration.notice`. The star is a `toggle` prop of the detail base, separate from `more`, because the iOS `more` fades with the floating buttons while the star must stay pinned. The star's notice and `TrackMenuHost`'s notice (a like failure) are drawn at the same position and can overlap if both fire within `motion.duration.notice`; accepted as rare, not worth a shared notice host.

## Platform differences

- iOS: the favorite star stays fixed like the back, in every scroll phase; the bar keeps its spacer in that slot.
- iOS: the floating buttons use native glass on iOS 26+, `GlassSurface`'s solid fallback elsewhere. The back's native glass never fades (the back stays fixed); the top bar has no glass on any platform. On iOS the content under the top strip is blurred; Android has no blur.
- Android: the solid fallback draws the buttons; the back button draws an arrow (ADR 027); it and the favorite star stay in place through the scroll, only their circles fading.
- Android: the collapsed top bar is the Material 3 small top app bar: the floating back, then the title from the start on one line with an ellipsis, running to the favorite star's slot; iOS keeps the title centered in the strip (ADR 027).

## States

The floating back button is drawn in every state; with data it stays fixed over the top bar on both platforms; on Android its circle fades as the bar arrives.

| State            | What is drawn                                                                                           | i18n keys                                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Loading          | `DetailSkeleton` image variant (full-width hero block, title bar at its bottom left, then rows), static | `common:loading`                                                                                                                         |
| With data        | the image hero and the four sections                                                                    | `artist:popular`, `artist:albums`, `artist:singles`, `artist:similar`, `artist:kind.single`, `artist:kind.ep`, `artist:trackUnavailable` |
| Expected empty   | each empty list hides its section; all four empty draw the hero and the name only                       |                                                                                                                                          |
| Error with retry | `FailureState` (cause from `queryFailure`); retry refetches                                             | `common:error.{offline,slow,server}.{title,body}`, `common:retry`                                                                        |
| Unavailable      | `EmptyState` with no action, for `invalid_request`                                                      | `artist:notAvailable`                                                                                                                    |

The row of the current popular song (whoever started it) draws the now playing bars over its cover on a
scrim, with no row background; the bars are frozen while paused and static under reduce motion. An
unavailable song is never marked.

The back button is labeled `artist:back`.

The favorite star (ready body only): off (`artist:favorite.add`), on (`artist:favorite.remove`), disabled while `GET /library/artist/{id}` loads or fails. Notices: `artist:favorite.added`, `artist:favorite.removed`, and `common:error.generic` in the error tone when the save or remove fails. A remove answered `library_item_not_found` counts as removed.

## Data

| Route                         | Paginated                                         | Cache-Control                                             | Reasons listed                                                                                    | Branches on                                                                                       |
| ----------------------------- | ------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `GET /artist/{artist_id}`     | no; songs, albums, singles and related come whole | `max-age=<seconds left>`, at most 12 h; errors `no-store` | `invalid_request` (422), `unauthorized` (401), `upstream_error` (502), `upstream_timeout` (504)   | `invalid_request` draws `artist:notAvailable`; everything else draws the generic error with retry |
| `POST /recents`               | no                                                | `private, no-cache`                                       | `invalid_request`, `unauthorized`, `upstream_error`, `upstream_timeout`                           | none; a failure is logged and nothing is drawn                                                    |
| `GET /library/artist/{id}`    | no                                                | `private, no-cache`                                       | `invalid_request`, `unauthorized`, `upstream_error`, `upstream_timeout`                           | none; a failure disables the star                                                                 |
| `POST /library`               | no                                                | `private, no-cache`                                       | `invalid_request`, `unauthorized`, `upstream_error`, `upstream_timeout`                           | none; a failure rolls the star back and draws the error notice                                    |
| `DELETE /library/artist/{id}` | no                                                | `private, no-cache`                                       | `invalid_request`, `library_item_not_found`, `unauthorized`, `upstream_error`, `upstream_timeout` | `library_item_not_found` is a removal                                                             |

A well-formed id that does not exist comes back as `upstream_error`, so it draws the generic error.
Any of the four lists `[]` is `ok: true`: an expected empty state, never a retry.

Starting a list from a popular song registers it with `POST /recents`, and a failure never stops the music.

## Navigation

Route `/artist/[id]`, declared once in the shared stack of the four tabs (ADR 020). It opens from the
Search top artist, a Home artist recent, an album's artist names with an id, and similar artists.
Albums and singles push `/album/[id]`. Back pops the stack, or replaces with `/` when there is
nothing to go back to.

## i18n namespace

`artist` and `common`.

## Checked by hand

Screenshots of an artist on iOS and Android; the crop and fade on real artist images, the name's
legibility over bright images and the floating back button over the image; no white edge during a
push and a swipe-back in every tab, on the JS tab bar and on NativeTabs (iOS 26+); the now playing bars on a popular song, moving, frozen on pause and static under reduce motion.
Also: the header collapse on scroll (the hero image fading, then the floating buttons, the title and the top bar, in that order, without dropped frames on iOS and Android); on iOS the floating back staying fixed and tappable at every scroll position, the title never under it, and the strip's fade matching the top of the wash and ending with no edge under the back, and the strip's transparent bottom catching taps over the first visible row; TalkBack reading each floating button once at every scroll position and the bar's title once collapsed, and VoiceOver reaching the fixed back and the bar's title once collapsed.

Also: the entry cascade on iOS and Android: its order, the 300 ms and 60 ms feel, the start after the push with cached data (back and reopen) and at once after the skeleton, no animation on rows of a later page, the floating buttons visible from the first frame with the native glass on iOS 26+, nothing moving under reduce motion, the header collapse unchanged after it. The songs entering in two steps and the carousels with the second, the artist at rest identical to before (with songs, with no songs, with no carousels).

Also: the iOS strip blur: absent at the top, fading in with the strip and following the scroll with no flicker or dark flash, full at the top and gone at the strip's bottom edge with no visible border or cut, about 4 points (tune `blur.detailStrip`), no change under reduce motion other than the strip's own, the floating back and the title above it unchanged, a development build rebuilt after the install.

The Android back arrow, and the chevron unchanged on iOS (ADR 027).

The favorite star: the feel of its pop and its absence under reduce motion, the native glass behind it on iOS 26+, fixed on iOS at every scroll position, only its circle fading on Android, VoiceOver and TalkBack reading the label and the selected state, and the round trip against the real API (save, reopen, see it filled and in the library).

The collapsed bar on Android: the title starting right after the back arrow, a long title ending in an ellipsis at the end padding, and the title unchanged (centered) on iOS (ADR 027).

Covers (ADR 029): the image hero loads at high priority, draws `medium` while `large` loads, and keeps its gray layer until either is there.
