# Playlist

An own, the liked or a genre playlist, on the detail screen base.

## Purpose

Show a playlist: its cover, title, creator, description, meta line and tracks.
There are three kinds, chosen by the `source` param of the route: `user` (an own
playlist), `liked` (the liked songs) and `genre` (a curated playlist). Own and liked
tracks load with infinite scroll, asked for two screens before the end of the list, with skeleton rows under the last track while the next page loads; a genre playlist loads whole with its header, in one request. Pressing a track plays the loaded tracks from it, with the playlist as the
source (`player.md`). A track skipped as unavailable on this device (`player.md`) is dimmed, not pressable, without menu (so, in an own playlist, without Remove from this playlist there; the edit mode of its tracks still removes it), announced by `playlist:trackUnavailable`, and play and shuffle skip it (shuffle keeps the backend's count rule). Every track ends with a more button that opens the track menu (`track-menu.md`); in an own playlist the menu also offers Remove from this playlist, which refreshes the header and the tracks, and the liked and genre playlists never offer it. A row under the header plays the whole playlist from its first track with shuffle off, or shuffled from a random track with shuffle on (shuffle needs two tracks), and registers the recent like a track press; own and liked load every remaining page first, with the pressed button busy. A genre playlist can also be saved to the library; own and liked never can. An own playlist's options button edits its title and description, opens an edit mode to reorder and remove its tracks, or deletes it; sharing is a later issue.

An unsaved AI playlist (issue 184) is a fourth kind, drawn by the same screen from the route `/playlist-ai/[id]`: the playlist the chat found and the user has not saved, read from core's in-memory store of unsaved AI playlists (`core.aiUnsavedPlaylists`, kept in the local database with no cap; ADR 039 (h) and (i)). It draws the AI cover as the hero, "Beatly" as its creator, the meta line with the song count and no duration, every found song as the usual row with its more button, and the usual play and shuffle row, which plays under the `ai` source; Guardar (the plus button, `playlist:save`) sits in the side slot where an own playlist has its options. It makes no Beatly API call to read and registers no recent. Once saved, from any screen of it (the one that saved, or a second one of the same playlist), it draws the saved playlist; it is unavailable only when the playlist was dropped from the store (sign-out, its conversation or the history deleted, an unknown id).

## Layout

- Collapse: the header collapses into the top bar on scroll (`DESIGN.md`, "Detail screen base"): the cover shrinks and fades, the bar is drawn on the cover color (neutral for liked). On iOS the floating back stays fixed and the bar is a strip with no back of its own, reaching from the top edge to `spacing.sm` past `spacing.xs` under the back's bottom edge, with no background: the dominant color and a light shade, both fading to transparent at its bottom edge (the base surface for liked). Under the strip the content is blurred slightly (`blur.detailStrip`), full at the top and fading to zero at the strip's bottom edge, appearing with the strip (`DESIGN.md`, "Detail screen base").
- Entry: the content enters in a top-down cascade (`DESIGN.md`, "Detail screen base"): the cover over its wash, the title, the info and action row, the first 3 tracks, then the other tracks on screen, `motion.detailCascade.*`. At once when the tracks arrive, after the navigation transition when they were cached. Tracks of a later page do not animate. Nothing moves under reduce motion.

Everything is drawn by `DetailScreen` (`DESIGN.md`, "Detail screen base"), except
the info block:

- Hero: the cover in `layout.heroCover`, `radius.sm`, `shadow.cover`, over the wash (`DESIGN.md`, Detail screen base: its curve and its extension under the hero)
  from `image.color` (neutral for liked). Own: its
  `mosaic`, the single image with one, the placeholder with none. Liked: the accent tile with the heart. Genre:
  its `mosaic`, or `image` with none. The hero cover and its mosaic cells draw `medium`. The wash is `image.color` of the first mosaic element, or of the image when the mosaic is empty (genre) (ADR 030); liked stays neutral. A color arriving on a refetch fades in over `motion.duration.base`. The responses are `private, no-cache` and `no-store`, so a pending color is picked up on the next mount of the screen.
- An own AI playlist (`source: "ai"`, `cover` `{family, hue}`): the hero draws the `AiCover` of its family at `layout.heroCover` instead of the mosaic, and its entrance plays only the first time this playlist is opened on this device (`useAiCoverAnimation`; the screen waits for that local read before drawing, so a seen cover never flashes an animation; saving it from the chat carries to the saved id only the places actually seen, card and/or header); the creator row is Beatly (the brand mark and `common:brand`) and its recent is registered with `common:brand` as subtitle and kind `user`. The wash of an AI cover, saved or unsaved, is the cover's own color and not the mosaic's (ADR 042): `aiCoverWash` takes the family's `wash` token, rotates it by the cover's hue and adjusts it to the dark theme, with no request.
- Info: `layout.gutter` on the sides, `spacing.xs` gap, nothing below it (the detail base owns the space to the action row).
  - Creator row, `layout.creatorGap` (4) gap: a `layout.creatorMark` (20) mark (the user's avatar, drawing one initial, for
    an own playlist, the brand mark on `color.accent.primary` in `radius.full` for a
    genre playlist) and the name in `typography.rowTitle` and `color.text.secondary`.
    Liked has none; an own playlist has none when the profile fails.
  - Description in `typography.body` and `color.text.secondary`, when there is one.
  - Meta line in `typography.meta` and `color.text.tertiary`: Private or Public (own
    only), the song count and the duration in hours and minutes.
- Action row: `DetailActions` (`DESIGN.md`, "Detail screen base") between the info and the
  tracks, drawn by the detail base's `actions` slot with `spacing.lg` above it and `spacing.sm` below it (the screen adds no padding, margin or wrapper): play and shuffle always;
  play disabled when the loaded list is empty, shuffle when the playlist has fewer than two
  tracks by the backend's count, `total_count` for own and liked (never the loaded pages) and
  `track_count` for genre (`len(tracks)` on `GET /public/genre-playlists/{id}`); playlist tracks
  are always playable, so both counts are playable counts; save only
  on a genre playlist, disabled while its state loads or when reading it failed. While play or
  shuffle loads the remaining pages of an own or liked playlist, the pressed button is busy and
  both are disabled. On an own and a genre playlist the row is a centered group, `layout.gap` apart: shuffle, play
  (`PlayButton`), and a side button, `layout.controlHeight` like shuffle: save on a genre playlist, or
  the options button on an own playlist (an `IconButton` `more` opening a `Sheet` of `ActionRow`s
  on both platforms) with Edit details (`pencil`), Edit tracks (`gripVertical`) and Delete playlist (`trash`, destructive); never
  on liked, genre or albums; no share or search button yet. The options open the sheet on iOS too,
  unlike the track menu's system menu (ADR 023): the iOS menu is anchored to the button, and a
  playlist-wide action reads better as a sheet from the bottom. When the pill shrinks (on the native driver, no layout
  animated) shuffle and the side button follow it toward the center and end `layout.gap` from the circle. On the liked playlist the row
  is two `Button` pills of the same width filling the row between the gutters, `layout.controlHeight`
  tall and `layout.gap` apart: play (`primary`, glyph and `playlist:play`) and shuffle (`secondary`,
  glyph and `playlist:shuffle`).
- Edit sheet: the `CreatePlaylistSheet` layout (`spacing.lg` form gap, two `field` buttons `spacing.md`
  apart) with the name and the description prefilled and no public switch. Save is disabled while
  nothing changed or the title is empty or over 200 characters, and sends only the changed fields.
- Delete: the native `Alert` (destructive Delete and Cancel) asks first. A failed delete shows the
  floating error `Notice` (`layout.gutter` sides, `spacing.md` above the tab bar clearance, shown for
  `motion.duration.notice`; each failure restarts the timer; drawn as the Material 3 snackbar on Android, ADR 027).
- Edit tracks (`EditTracksScreen`, route `/playlist-edit/[id]`): a header in a `SafeAreaView` (top edge)
  with a back `IconButton` (`back`, `playlist:back`), the title (`typography.title`) and a ghost
  Done button, `layout.gutter` on the sides and `spacing.sm` between. It loads every page of the tracks
  first (the same `loadAll` that play uses, waiting for the refetch of the cached pages to end so the
  edit starts from the server's order) and draws the loading state meanwhile. Then the list, on a
  `color.surface.base` screen that clears the tab bar with `useTabBarClearance`:
  - iOS with the ExpoUI module (`NativeEditList`, ADR 025): a SwiftUI `List` in edit mode, plain style;
    the system draws the drag handles, the minus button and the swipe to delete. Rows are text only,
    the title over the artists, without a cover: `@expo/ui`'s `Image` cannot draw a remote URL. Every row is drawn at once (rows passed as data, recycling off), as before SDK 58.
  - Android and an iOS build without the module (`ReorderList`): rows
    `layout.controlHeight + 2 * spacing.xs` tall with a remove button (`x`) at the start, the cover,
    title and artists, and a drag handle (`gripVertical`) at the end. Holding the handle lifts the row
    (`color.surface.raised`, `shadow.floating`) while it follows the finger; the other rows make room
    over `motion.duration.fast` (at once under reduce motion); the list does not scroll while a row is
    held and auto-scrolls inside `motion.reorder.edge` of either end at `motion.reorder.speed`.
    Each row is one accessible element announcing its position, with Move up and Move down actions
    (none past the ends).
    Every gesture redraws the list at once and goes to core's `createTrackEditor`, which sends the
    requests one at a time in the order they were made. A failed request shows the floating error notice
    (placed like the delete's), drops the edits queued behind it, and once the queue settles reloads the
    tracks from the server, so the list draws the server's order. Done is busy until the queue is empty
    and then goes back; back (button, swipe, hardware) leaves at once and the queue finishes on its own.
    Leaving, once the queue has settled and only if something was sent, refreshes the header, the
    tracks, `library`, `playlists/mine` and the membership of each removed track. Playback is never
    touched: when the edited playlist is the playback source the queue keeps playing in the old order.
- Play button: idle (the playlist is not the playback source) it is a pill with the play glyph and
  `playlist:play`; pressing it plays the whole list from the first track, after loading every page of
  an own or liked playlist (the pressed button shows the spinner meanwhile). Playing starts the list under the playback source `playlist` (own), `genre_playlist` or `liked`, which the player sends with up next (`player.md`). Pressing it, the label
  fades out (`motion.playButton.labelFade`), then the `layout.playButtonPill` pill, holding the play
  glyph, shrinks to the circle (`motion.playButton.shrink`, ease in-out), even when the start is
  instant; only then does it draw the spinner, or the pause glyph, scaling in over
  `motion.playButton.scaleIn`, if playback already started. While the stream loads it is a circle with a spinner (a
  mid-track buffer shows it too); playing it is a circle with the pause
  glyph, labelled `playlist:pause`, and pressing it pauses; paused it shows the play glyph and pressing
  it resumes. Once the list has ended (paused on its last track) pressing it restarts the list from position 0 of the current play order: the first track with shuffle off, the first of the shuffled order with shuffle on. Under reduce motion neither the fade, the shrink nor the scale-in animate.
  On the liked playlist the play pill never shrinks: it shows Play, the spinner while the pages and the stream load, the pause glyph with `playlist:pause` while the list plays, and Play again when paused.
- The row of every occurrence of the current track (whoever started it) draws the now playing bars
  over its cover on a scrim, with no row background, and is announced as selected; the bars are frozen
  while paused and static under reduce motion.
- Tracks: one `MediaRow` `regular` per track (`layout.rowCover` cover, the track's `image` at `small`), in API order.
  While the next page of an own or liked playlist loads, `DetailScreen` draws `layout.skeletonRows` skeleton rows (`DetailSkeleton`'s `SkeletonRow`) under the last track, announced as `common:loading`; they give way to the page's tracks when it arrives, and there is no footer when there is no next page. The list asks for the next page at `onEndReachedThreshold` 2 (two screens before the end). The same footer also shows while play or shuffle loads every remaining page, because the next-page loading flag is true between those pages; it is the true state and is drawn on purpose.
  The bottom clears the tab bar with `useTabBarClearance` (the bar's clearance, plus the mini player's when a track is loaded).

## Platform differences

- iOS: the floating buttons use native glass on iOS 26+, `GlassSurface`'s solid
  fallback elsewhere. The back's native glass never fades (the back stays fixed); the top bar has no glass on any platform. On iOS the content under the top strip is blurred; Android has no blur.
- Android: the solid fallback draws the buttons.
- Android: the floating error notice is the Material 3 snackbar (inverse surface, extra-small corners, no glyph); iOS keeps the glass bar (ADR 027).
- Android: the back buttons (detail header, Edit tracks) draw an arrow and the more and options buttons three vertical dots (ADR 027); iOS keeps the chevron and the horizontal ellipsis.
- Edit tracks: iOS with the `ExpoUI` module draws `NativeEditList` (the system list); Android
  and an iOS build without the module draw `ReorderList`.
- Android: the collapsed top bar is the Material 3 small top app bar: the floating back, then the title from the start on one line with an ellipsis, running to the end padding (the screen passes no bar action); iOS keeps the title centered in the strip (ADR 027).

## States

The floating back button is drawn in every state; with data it stays fixed over the top bar on both platforms; on Android its circle fades as the bar arrives.

| State                         | What is drawn                                                                                                                                                                           | i18n keys                                                                                                                                                                                                                                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading                       | `DetailSkeleton`, static, while the header or the tracks load                                                                                                                           | `common:loading`                                                                                                                                                                                                                                                                              |
| Loading the next page         | skeleton rows under the last track (own and liked)                                                                                                                                      | `common:loading`                                                                                                                                                                                                                                                                              |
| With data                     | the hero, title, info and tracks; the song count with plural forms                                                                                                                      | `playlist:liked`, `playlist:private`, `playlist:public`, `playlist:songs`, `playlist:durationMinutes`, `playlist:durationHours`, `common:brand`, `playlist:play`, `playlist:shuffle`, `playlist:save`, `playlist:unsave`, `playlist:pause`, `playlist:options.*`, `playlist:trackUnavailable` |
| Expected empty                | `EmptyState` under the header when there are no tracks                                                                                                                                  | `playlist:empty`                                                                                                                                                                                                                                                                              |
| Error with retry              | `FailureState` (cause from `queryFailure`); retry refetches only the query that failed                                                                                                  | `common:error.{offline,slow,server}.{title,body}`, `common:retry`                                                                                                                                                                                                                             |
| Unsaved AI: ready             | the AI cover, "Beatly", "N songs", the rows, play, shuffle and Guardar                                                                                                                  |
| Unsaved AI: not found         | `EmptyState` `playlist:notFound`, when the id is not in the store (signed out, its conversation or the history deleted)                                                                 |
| Unsaved AI: saving            | Guardar disabled until the save answers; on success the route is replaced by `/playlist/[id]` of the saved playlist                                                                     |
| Unsaved AI: save failed       | the floating error notice (`common:error.generic`) and Guardar enabled again                                                                                                            |
| Not found                     | `EmptyState` with no action, for `playlist_not_found` on either query                                                                                                                   | `playlist:notFound`                                                                                                                                                                                                                                                                           |
| Play all offline              | with pages left, play all fails at once with the offline playback strip (`player:strip.offline`); tapping the strip runs the play all again; nothing starts when the connection returns | `player:strip.offline`                                                                                                                                                                                                                                                                        |
| Edit sheet                    | idle, invalid title with the inline message, busy save, failed save with the generic error and the input kept                                                                           | `playlist:edit.*`, `common:error.generic`                                                                                                                                                                                                                                                     |
| Delete                        | the native confirmation; a failed delete draws the floating error notice and stays                                                                                                      | `playlist:delete.*`, `common:error.generic`                                                                                                                                                                                                                                                   |
| Edit tracks: loading          | `LoadingState` until every page has loaded (also while the server order reloads after a failed edit)                                                                                    | `common:loading`                                                                                                                                                                                                                                                                              |
| Edit tracks: with data        | the list with a handle and a remove control per row, the header with Done                                                                                                               | `playlist:editTracks.*`, `playlist:artistSeparator`                                                                                                                                                                                                                                           |
| Edit tracks: expected empty   | `EmptyState` `music`                                                                                                                                                                    | `playlist:empty`                                                                                                                                                                                                                                                                              |
| Edit tracks: error with retry | `FailureState` (cause from `queryFailure`) when a page fails; retry refetches and loads the rest                                                                                        | `common:error.{offline,slow,server}.{title,body}`, `common:retry`                                                                                                                                                                                                                             |
| Edit tracks: not found        | `EmptyState` with no action, for `playlist_not_found`                                                                                                                                   | `playlist:notFound`                                                                                                                                                                                                                                                                           |
| Edit tracks: failed edit      | the floating error notice, then the server order reloaded                                                                                                                               | `common:error.generic`                                                                                                                                                                                                                                                                        |

The back button is labeled `playlist:back`.

## Data

The unsaved AI playlist reads no route to be drawn: its title, cover and songs come from `core.aiUnsavedPlaylists`, read through `useUnsavedAiPlaylist`; `usePlaylistHeader`, `usePlaylistTracks` and `useProfile` are disabled for it. It is drawn at once with whatever colors its songs have; opening it, `useFillAiColors` asks `core.aiPlaylistColors` for the missing ones (ADR 042): `POST /images/colors` (`Cache-Control: no-store`, no query hook) about 1 s later, then only the `pending` ones after 1, 2 and 4 s. A ready color goes to the store and the queue; nothing is asked when none is missing. Every reason (`invalid_request`, `unauthorized`, `rate_limited`, `upstream_error`, `upstream_timeout`) and a transport failure are logged and drawn nowhere, and the next opening asks again. Guardar is the existing `useSaveAiPlaylist`: `POST /playlists` with `{title, is_public: false, source: "ai", cover, tracks}`; every failure (`invalid_request`, `unauthorized`, `order_key_conflict`, `upstream_error`, `upstream_timeout`, a transport failure) draws `common:error.generic`, and no reason is branched on. On success the playlist leaves the store, the playing `ai` source is swapped to the saved playlist keeping the queue, and the cover's seen places carry over to the saved id.

| Route                                      | Paginated   | Cache-Control       | Reasons listed                                                                                                               | Branches on                                                                       |
| ------------------------------------------ | ----------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `GET /playlists/{id}`                      | no          | `private, no-cache` | `playlist_not_found`, `invalid_request`, `unauthorized`, `upstream_*`                                                        | `playlist_not_found`                                                              |
| `GET /playlists/{id}/tracks`               | yes, cursor | `private, no-cache` | `playlist_not_found`, `invalid_request`, `invalid_cursor`, `unauthorized`, `upstream_*`                                      | `playlist_not_found`                                                              |
| `GET /playlists/liked`                     | no          | `private, no-cache` | `unauthorized`, `upstream_*`                                                                                                 | none (generic error)                                                              |
| `GET /playlists/liked/tracks`              | yes, cursor | `private, no-cache` | `invalid_request`, `invalid_cursor`, `unauthorized`, `upstream_*`                                                            | none; `invalid_cursor` by the helper                                              |
| `GET /public/genre-playlists/{id}`         | no          | `no-store`          | `playlist_not_found`, `invalid_request`, `upstream_*`                                                                        | `playlist_not_found`                                                              |
| `GET /library/{kind}/{external_id}`        | no          | `private, no-cache` | `invalid_request`, `unauthorized`, `upstream_error`, `upstream_timeout`                                                      | none; a failure leaves save disabled (genre only)                                 |
| `POST /library`                            | no          | `private, no-cache` | `invalid_request`, `unauthorized`, `upstream_error`, `upstream_timeout`                                                      | none; a failure rolls the save button back                                        |
| `DELETE /library/{kind}/{external_id}`     | no          | `private, no-cache` | `library_item_not_found`, `invalid_request`, `unauthorized`, `upstream_error`, `upstream_timeout`                            | `library_item_not_found` leaves it not saved; anything else rolls the button back |
| `PATCH /playlists/{id}`                    | no          | `private, no-cache` | `playlist_not_found`, `invalid_request`, `unauthorized`, `upstream_error`, `upstream_timeout`                                | none; every failure is the generic error inline in the sheet                      |
| `DELETE /playlists/{id}`                   | no          | `private, no-cache` | `playlist_not_found`, `invalid_request`, `unauthorized`, `upstream_error`, `upstream_timeout`                                | `playlist_not_found` counts as deleted; anything else is the floating error       |
| `POST /playlists/{id}/move-track`          | no          | `private, no-cache` | `order_key_conflict`, `playlist_not_found`, `invalid_request`, `unauthorized`, `upstream_error`, `upstream_timeout`          | none; every failure is the floating error notice and a reload                     |
| `DELETE /playlists/{id}/tracks/{track_id}` | no          | `private, no-cache` | `playlist_not_found`, `invalid_request` (a malformed playlist id only), `unauthorized`, `upstream_error`, `upstream_timeout` | none; every failure is the floating error notice and a reload                     |
| `POST /recents`                            | no          | `private, no-cache` | `invalid_request`, `unauthorized`, `upstream_error`, `upstream_timeout`                                                      | none; a failure is logged and nothing is drawn                                    |

`GET /public/genre-playlists/{id}` carries the header and the tracks of a genre
playlist, so the paged tracks query never runs for it.

Play and shuffle of an own or liked playlist fetch every remaining page of `tracks` through the shared infinite-query hook (`loadAll`) before starting, so the queue holds the whole list in the API's order; a failed page puts the query in error and draws the whole-body error, and the start does not happen. Leaving the screen while the pages load cancels the start: nothing plays. A genre playlist already has every track. `GET /playlists/{id}/track-ids` is not used. Play sets shuffle off and shuffle sets it on before starting; a row press leaves the flag as it is.

Save (genre only, never on own or liked) sends `{ kind: "playlist", source: "genre", external_id, title }` with `thumbnail_url` (the first legacy cover url, never drawn) when there is one, and no `artist`. The button flips at once and rolls back if the write fails.

Edit sends only the changed fields (an emptied description as `null`) and refreshes the header, `library`, `playlists/mine` and `recents`. Delete counts `playlist_not_found` as deleted, goes back and refreshes `library`, `playlists/mine` and `recents`. Delete is confirmed with React Native's `Alert.alert`, not a `packages/ui` component, so its look is the OS's and not the tokens'. Delete does not refresh the deleted playlist's own queries (header and tracks), so the screen does not flash the unavailable state before it goes back. Neither registers a recent. A saved edit renames the playback source when this playlist is playing, so the player's "playing from" shows the new title; the queue and the track are kept. `useUpdatePlaylist` is the first query hook that writes to playback (`playback.renameSource`, in its `onSuccess`): the rename has to land with the confirmed title of the PATCH response, the same moment the queries refresh, and the playback controller only changes `source.name` when that playlist is the current source. A delete never touches playback, so a deleted playlist that is the playback source keeps playing its queue under its old name.

Edit tracks sends `POST /playlists/{id}/move-track` with `{ old_position, new_position }`, both 1-based positions in the fully loaded list (`index + 1`; `new_position` is the track's final position), and `DELETE /playlists/{id}/tracks/{track_id}` for a removal. The requests go one at a time, in the order the gestures were made, because every position is computed against the order the previous request left; after the first failure the edits queued behind it are dropped, since their positions would refer to an order the server never reached, and the tracks are reloaded. The sequencing is a `core` service (`createTrackEditor`) and not TanStack's mutation `scope`, which also serializes but cannot drop the mutations queued behind a failure, so it would send positions computed against an order the server never reached; the one precedent of a chained-request service (`createPlaylistWithTrack`) is in `core` too. The reload resets the tracks query that `PlaylistScreen` behind the edit mode also reads, so after a failed edit that screen returns to its first page and refetches; its `loadMore` keeps working. Leaving refreshes the header (count, duration, mosaic), the tracks, `library`, `playlists/mine` and the membership of the removed tracks. Playback is never touched. Home's playlist recents keep the cover they were registered with: a reorder that changes the first cover does not change that recent's image.

Home's recents follow both: a rename updates the title of the playlist's recents and a delete removes them, on the backend (`PATCH` and `DELETE /playlists/{id}` in `docs/api/playlists.md`), and the `recents` refresh after each makes Home show it without reopening the app.

Starting a list from a track registers the playlist with `POST /recents`, and a failure never stops the music.

A failed later tracks page replaces the whole screen with the error and retry, as
Home and Library do; it does not keep the loaded tracks with an inline error.

Each track row is keyed `track_id:position`, because the same track can appear
more than once in a playlist. If the playlist is edited while it is being paged,
positions can shift between pages and two rows can end up with the same key. That
collision is accepted: the paging cursor is the backend's, and the client does not
dedupe or re-sort across pages.

Every one is stale at once, so each query refetches on mount. The liked title comes
back as an identifier, so the screen draws `playlist:liked` instead. A saved genre
playlist whose id is not a genre playlist draws the generic error.

A detail without `thumbnail_urls` or `mosaic` draws the generic error on purpose: the field is
required, so a backend regression surfaces as a schema failure rather than a
placeholder cover.

## Navigation

An unsaved AI playlist opens at `/playlist-ai/[id]`, one file in the shared tab stack (ADR 020), in the current tab, from the AI chat's card and from the player's "Playing from" while it is in the store. Guardar replaces it with `/playlist/[id]` of the saved playlist in the same tab. Its only param is the unsaved id, which never reaches the Beatly API.

Route `/playlist/[id]?source=`, declared once in the shared stack of the four tabs
(ADR 020). It opens from Home "Your playlists" (`user`), Library rows (`liked`,
`user`, `genre`, as the entry's `source`) and the genre grid (`genre`), always inside
the current tab, and from Home playlist recents (`source` from the recent's
`metadata.kind`; the liked recent's id is `liked`); a playlist recent without a kind
is not pressable. A missing or unknown `source` reads as `user`. Back pops the stack,
or replaces with `/` when there is nothing to go back to.

Edit tracks opens from the options sheet of an own playlist, at `/playlist-edit/[id]`, one file in the shared tab stack (ADR 020), in the current tab. Back, the swipe and the hardware button leave at once; Done waits for the queue.

## i18n namespace

`playlist` and `common`.

## Checked by hand

Issue 210, on iOS and Android with the real API: each family's background behind the AI cover, at different hues, on a saved and an unsaved playlist; a color fading in on the player and the mini player while an AI playlist plays, with no audio glitch; the colors still there after killing the app.

Issue 184, on a device: an unsaved AI playlist opened from the card in each of the four tabs (including the native tabs on iOS 26+) landing in that tab with the chat's exit animation playing under it; the header cover's entrance the first time and still afterwards; Guardar replacing the route with no flash; the lock screen and the notification showing the playlist's tracks.

- VoiceOver on the iPhone: the error of a field or a form announced when it appears and again on a repeated failure, and focusing a field reading its label and then its error.

The play pill shrink without dropped frames while playback starts, on iOS and Android, and taps on shuffle and on the side button during and right after the shrink reaching them, not play. The SwiftUI list in edit mode on iOS: its look in the dark theme, the system handles, the swipe and minus delete, and the move landing where the row was dropped; no `List.ForEach` deprecation warning in the development log; the Android drag on a device: the lifted row following the finger, the others making room, no scroll while held, auto-scroll near both edges on a playlist of more than 50 tracks (and a few hundred), and the values of `motion.reorder.edge` and `motion.reorder.speed`; that the order and the removals persist after closing and reopening, and Home and Library updating; VoiceOver and TalkBack announcing the position and the move action; editing the playing playlist; the `ReorderList` fallback on an iOS build without the module; the options sheet on iOS and Android; the native confirmation on both platforms; a rename and a delete seen in Home and Library without reopening the app; deleting the playing playlist; screenshots of the three kinds on iOS and Android; the label fade, then the eased shrink with shuffle and the side button following toward the center, on an own, a genre playlist and an album (instant start) and a long own playlist, before the spinner or pause; the liked playlist's two pills filling the row and the play pill's Play, spinner and Pause; a rename of the playing playlist shown as the player's source; the play pill shrinking to a circle and scaling in as pause, the now playing bars moving, freezing on pause and static under reduce motion; play and shuffle on a real own or liked playlist of more than 50 tracks; saving a genre playlist and finding it in the library; infinite scroll with a real
gesture on a playlist of more than 50 tracks; real covers on an own playlist header; a playlist recent of each kind opening from
Home; real covers, the backend's color wash (and its fade when a pending color arrives on a refetch)
and the brand mark at `layout.creatorMark`; swipe-back per tab and the native tab
bar on iOS 26+; and the album screen scrolled to its carousels after its list moved
to a `FlatList`; the next-page skeleton rows on a real own or liked playlist of more than 50 tracks with a slow network, and the next page asked for early enough that a normal scroll rarely reaches them.
Also: the header collapse on scroll (the cover shrinking and fading, then the floating buttons, the title and the top bar, in that order, without dropped frames on iOS and Android); on iOS the floating back staying fixed and tappable at every scroll position, the title never under it, and the strip's fade ending with no edge under the back, and the bar and the strip at full color while the hero wash starts at `color.gradient.detailHero` intensity (0.70), so the top of the wash is lighter than the strip and the bar by design (matching them is out of scope), and the strip's transparent bottom catching taps over the first visible row (album, playlist); TalkBack reading each floating button once at every scroll position and the bar's title once collapsed, and VoiceOver reaching the fixed back and the bar's title once collapsed; the bar title's legibility over bright dominant colors and the bar at full color.

Also: the entry cascade on iOS and Android: its order, the 300 ms and 60 ms feel, the start after the push with cached data (back and reopen) and at once after the skeleton, no animation on rows of a later page, the floating buttons visible from the first frame with the native glass on iOS 26+, nothing moving under reduce motion, the header collapse unchanged after it.

Also: the iOS strip blur: absent at the top, fading in with the strip and following the scroll with no flicker or dark flash, full at the top and gone at the strip's bottom edge with no visible border or cut, about 4 points (tune `blur.detailStrip`), no change under reduce motion other than the strip's own, the floating back and the title above it unchanged, a development build rebuilt after the install.

The arrow and the three vertical dots on Android (detail header, options, Edit tracks), and the chevron and horizontal ellipsis unchanged on iOS (ADR 027). The snackbar on Android for a failed delete or edit.

The collapsed bar on Android: the title starting right after the back arrow, a long title ending in an ellipsis at the end padding, and the title unchanged (centered) on iOS (ADR 027).

## The sheet on Android

On Android the `Sheet` is the Material 3 modal bottom sheet (ADR 027, `ui` `Sheet`): attached to the bottom and side edges on `color.surface.raised`, `radius.xl` top corners, a `layout.modalHandleZoneAndroid` handle zone with a `layout.modalHandleWidthAndroid` x `layout.handleHeight` handle in `color.overlay.handleAndroid`, `spacing.xl` side padding, and the content above the bottom inset. A drag down from the handle zone (the only drag zone, so a scrolling list keeps its own scroll) closes it past `motion.dragToClose.*` and springs back with `motion.spring` short of it; the scrim and the system back close it; under reduce motion it does not follow the finger. On iOS the sheet is glass attached to the bottom and side edges like the system sheet, `radius.xl` top corners, its background reaching the bottom edge and its content the window's bottom inset plus `spacing.xl` above it. It opens and closes like the system sheet on both platforms: the backdrop fades in and out in place while only the sheet slides up on open and down on close, and under reduce motion both appear and disappear at once. On both platforms the sheet and its backdrop cover the tab bar and the mini player, and the sheet reads the window's insets, not a native tab's. The options sheet's `ActionRow`s are `layout.actionRowHeightAndroid` tall, full width, with an `icon.size.actionRowAndroid` icon and `spacing.lg` before the label; it has no track header or divider. The edit sheet is the sheet above with its form.

Left to verify by hand. On an Android phone: the sheet meeting the bottom and side edges and the content ending above the gesture bar, the drag feel and the spring back on a finger, the system back closing it, and the scroll of a long list next to the handle zone.

On Android the `Input`s are the Material 3 outlined text field (ADR 027, `ui` `Input`; see DESIGN.md, Text field): outline, label inside rising onto it on focus or with text, accent outline on focus, error color and the error under the field; iOS keeps its look; on iOS the field's error is announced and is the field's hint. The error line is the `ui` `ErrorText`: announced by VoiceOver when it appears and again on each new attempt, a polite live region on Android. Left to verify by hand on an Android phone: the label animation feel, the notch over the sheet surface, TalkBack reading the label once and announcing the error.

Covers (ADR 029): on Android a first open fades the mosaic and the row covers in, and back and reopen draws them at once, with no fade; iOS draws them with no transition; the brand mark unchanged on iOS and Android, also under iOS Smart Invert; screenshots before and after on iOS and Android match; the hero loads at high priority.

The hero wash on iOS and Android: no hard edge at the hero's bottom or at the end of the extension, the title, actions and first rows over it, the wash scrolling with them and not popping out on Android when the header leaves the screen, its top under the iOS strip once it fades in; tune `color.gradient.detailHero.intensity` only.
