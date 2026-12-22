# docs/adr

Architecture decision records for Beatly mobile. A record explains why
a non-obvious piece of the design is the way it is: the alternatives
considered and why they were rejected. The reasoning that would
otherwise live in a pull request description, which is where nobody
looks for it six months later.

## File name

    NNN-title-in-kebab-case.md

Three-digit number, zero-padded, followed by a hyphen and a
kebab-case title. The next record takes the next free number.

## Sections

Every record has the same three sections, in this order:

    ## Context
    ## Decision
    ## Consequences

## Immutability

A record, once written, is never edited. It is a record of a
decision made at a point in time, not a living document.

## Supersession

A decision that changes is documented as a new record, which
states explicitly which earlier number it supersedes. The earlier
record is left as it was written.

## Corrections

A record is never edited, so a statement in one that has since
become wrong is corrected here, in this README, not in the record
itself. That covers both sources of obsolescence: a later record
that replaced the decision, and the code moving on from what the
record described.

- `016-queries-do-not-retry-automatically.md` says a short network drop shows the error state instead of recovering silently. Since issue 163, queries pause while the device is offline and refetch on reconnect through `onlineManager` (stale and errored ones); `retry: false` is unchanged and the error state's retry is still the only retry of an online failure.
- `004-expo-audio-behind-the-player-port.md` lists correct duration on fragmented MP4 as a plan B trigger and says a reappearing duration bug is an upstream issue. Measured in issue 166: on iOS the engine reports exactly twice the real duration of fragmented MP4 streams and ends only at it, while position and seek are right. `core` does not trust the engine's duration: it uses the stream's, else the backend's, and ends the track at it, so this is not a plan B trigger. Since issue 170 the lock screen shows the effective duration through the expo-audio patch (037).
- `004-expo-audio-behind-the-player-port.md` says "No patch to native dependencies in CI. If a duration bug reappears with `expo-audio`, it is an upstream issue, not a build step." Since 037, expo-audio carries a pnpm patch to its native code for the lock screen.
- `004-expo-audio-behind-the-player-port.md` names "next and previous from the lock screen with the app in background" as a plan B trigger (switch audio library). Issue 170 found that the published expo-audio 58.0.10 cannot do it for a single `AudioPlayer`. Since 037 that gap is answered by a minimal pnpm patch to expo-audio, not by plan B: the owner decided in issue 170 that the published API already covers most of what is needed (background playback, lock screen metadata and controls), and the patch is minimal and removable once Expo ships upstream expo/expo#43538.
- `030-cover-color-from-the-backend.md` rejects polling or a refetch for a pending color and adjusting a color on the client, and says the player and mini player keep the color the queue was built with. Since 042, AI playlists alone ask `POST /images/colors` a bounded number of times for the missing colors, which reach the queue, and the color of an AI cover is adjusted on the client.
- `029-images-through-expo-image-behind-a-single-ui-importer.md` says "The dominant color still downloads the `small` tier separately, outside this cache". Since 030, no color is computed on the device and nothing is downloaded for it.
- `029-images-through-expo-image-behind-a-single-ui-importer.md` lists four behaviours of `Picture` and says a memory or disk hit draws at once on Android. Since issue 208 `Picture` also takes an optional placeholder, a lighter file drawn until the source loads (the artist hero draws `medium` under `large`); on Android the placeholder always fades in, cached or not, because `expo-image` does not apply `skipOnCacheHit` to it.
- `027-android-variants-follow-material-3.md` lists, as item 11, "A Material 3 navigation bar with the mini player resting on it". Since `035-android-docked-tab-bar-instead-of-material-3-navigation-bar.md` (issue #162) Android draws a docked bar in the style of the player sheet's tabs instead: no pill indicator, no surface of its own, a fade into the base surface, icon and name per tab, the mini player inside the same block.
- `021-stream-resolution-in-the-client-behind-a-config-port.md` says the resolver is the one caller of the `http` port besides the HTTP client. Since 038 the AI key service is a third caller, for the AI provider's key check; since 039 it checks the chosen one of three AIs.
- `021-stream-resolution-in-the-client-behind-a-config-port.md` says the resolver returns the chosen format's URL on both platforms. Since 041, iOS plays the audio playlist of the answer's HLS master when there is one; the format is still chosen, for its duration and as the URL when there is no master.
- `021-stream-resolution-in-the-client-behind-a-config-port.md` says Android takes `audio/mp4`, then `audio/webm`. Since 045 it takes `audio/webm` first and `audio/mp4` as the fallback.
- `007-supabase-for-auth-only-session-in-secure-store.md` says every other byte goes through the backend API. Since 038 the AI key check goes from the phone straight to the AI provider's fixed host with the user's own key.
- `011-no-secrets-in-code-and-provider-never-named.md` (as corrected by 021) says the client talks to the Beatly API, Supabase auth and the external provider. Since 038 it also calls the AI provider's fixed host; the AI provider is named and the external provider rule stands.
- `011-no-secrets-in-code-and-provider-never-named.md` says that
  `review-changes` greps every diff for `https://` literals and for the
  provider's name and hostnames. Since
  `013-short-path-for-docs-only-changes.md`, a docs-only change can
  reach a pull request without `review-changes` running. On that path
  the grep is run by hand before `scripts/ship.sh prepare`: the script
  does not read the diff, and `014-ship-through-a-script-and-a-skill.md`
  says why.
- `013-short-path-for-docs-only-changes.md` names a shipping agent as
  the last step of the loop, checking the three conditions against the
  diff and running the provider grep on the short path. Since
  `014-ship-through-a-script-and-a-skill.md` the loop ends with the
  `ship` skill over `scripts/ship.sh`, neither of which reads the diff:
  the conditions are checked by whoever picks the path, and the grep is
  run by hand before prepare.
- `013-short-path-for-docs-only-changes.md` admits the short path on
  three conditions, one of them "configuration that does not affect the
  build", and routes it as `implement-issue -> gate -> ship-issue`.
  Since `015-one-pass-loop-with-a-scripted-path-check.md` the path is
  one mechanical rule, printed by `scripts/loop-path.sh` from the
  changed files: short only when every file is a `.md` and none is
  `CLAUDE.md` or under `.claude/` or `.github/`. The gate runs inside
  `implement-issue` and inside `scripts/ship.sh`.
- `014-ship-through-a-script-and-a-skill.md` says that
  `scripts/ship.sh` refuses every path under `.claude/` and that
  `.claude/agents/` holds five agents. Since
  `015-one-pass-loop-with-a-scripted-path-check.md`,
  `.claude/settings.json` is versioned and the script stages it;
  `.claude/agents/` holds four agents, `refine-issue` having become a
  skill next to `create-issue` and `ship`.
- `012-squash-only-merges-on-main.md` says that lowering the commitlint
  header length limit to leave room for the " (#N)" GitHub appends is a
  follow-up. It is done: `header-max-length` in commitlint.config.js is
  64, so a title at the limit plus the suffix fits in 72 on main.
- `008-design-tokens-and-single-dark-theme.md` says the first `ui` PR
  is `tokens.ts` and the text component, before any screen. The first
  `ui` change (issue #9) added a single token, `color.surface.base`, in
  `packages/ui/src/tokens/color.ts`, so the Expo bootstrap could draw
  its dark root without a literal; the rest of the token set and the
  text component still come before the first real screen.
- `015-one-pass-loop-with-a-scripted-path-check.md` says
  `.claude/settings.json` allows only "the gate commands, the two
  scripts and `gh issue view`" without a prompt. Since issue #15, the
  allow list also has `pnpm format`, `pnpm --filter`, `pnpm exec
commitlint`, read-only git (`fetch`, `diff`, `status`, `log`,
  `ls-files`), `gh issue create`, `gh issue edit`, `gh label list`,
  `gh pr view` and `gh pr list`; the deny list is unchanged.
- `004-expo-audio-behind-the-player-port.md` says "The stream URL the
  port receives comes from the backend, like every other piece of data.
  The client does not resolve audio." Since
  `021-stream-resolution-in-the-client-behind-a-config-port.md`, the
  client resolves the stream URL in `core`, because the external
  provider's stream URLs are bound to the IP that resolves them.
- `011-no-secrets-in-code-and-provider-never-named.md` says the
  environment holds exactly three values and the client talks to the
  Beatly API and Supabase auth and to nothing else. Since
  `021-stream-resolution-in-the-client-behind-a-config-port.md`, the
  environment holds six public values (those three plus the stream
  endpoint, client name and version) and the client also calls the
  external provider's resolution endpoint. No secret and the provider
  never named still stand.
- `004-expo-audio-behind-the-player-port.md` does not say what the
  player's queue is. Since issue #43 the queue is the tracks loaded when
  a row is tapped, handed to the playback controller in `core`: the
  controller does not drive the infinite query, so a long paginated
  playlist (own or liked) stops after its loaded pages. Autoplay or an
  up-next list needs a new record.
- `023-native-track-menu-behind-a-single-ui-importer.md` says the single
  importer of `@expo/ui` is `components/NativeMenu.tsx`. Since
  `025-swiftui-edit-list-through-a-single-expo-ui-loader.md` it is the
  loader `components/swiftUI.ts`, and `NativeMenu` and `NativeEditList`
  draw through it.
- `023-native-track-menu-behind-a-single-ui-importer.md` says the tests fake
  `@expo/ui` at the module and report the `ExpoUI` module as missing in every
  screen test, so they take the sheet. Since issue #142 the player screen test
  also takes the system menu branch, with `isNativeMenuAvailable` mocked and
  `@expo/ui` faked at the module, to check the header's balance; the other
  screen tests still take the sheet.
- `017-native-tabs-and-glass-surfaces.md` says Android and older iOS draw
  `FloatingTabBar`, rejects native tabs on Android, draws every floating
  surface (the bar, the sheet) with `GlassSurface` and calls
  `isGlassAvailable()` the single platform test. Since
  `027-android-variants-follow-material-3.md` its Android part is replaced:
  Android follows Material 3 element by element, and the Android branches
  are decided by `isAndroidVariant()`, with `isGlassAvailable()` left as the
  glass test. 017 stays in force for iOS.
- `017-native-tabs-and-glass-surfaces.md` says the iOS tab bar comes from
  `expo-router/unstable-native-tabs`, a stable SDK's unstable API. Since
  issue #130 (SDK 58) it comes from `expo-router/native-tabs`, which SDK 58
  made stable; the rest of 017, as corrected above by 027, stands.
- `017-native-tabs-and-glass-surfaces.md` draws "every floating surface (the bar, the sheet)" with `GlassSurface`, and `027-android-variants-follow-material-3.md` says iOS keeps what it draws. Since `031-window-insets-from-a-root-context.md` (issue #144) the iOS `Sheet` is no longer floating: it is attached to the bottom and side edges like the system sheet, still drawn with `GlassSurface`.
- `011-no-secrets-in-code-and-provider-never-named.md` says the environment holds exactly three values and that all of them end up in the bundle. Since issue #172 the env also holds `APPLE_TEAM_ID`, the one build-time value without the `EXPO_PUBLIC_` prefix: the public Apple Team ID that `app.config.ts` copies to `ios.appleTeamId` for local iOS signing. It is not inlined into the JS bundle but lands in the app config embedded in the native build; it is public, not a secret, and not versioned. `.env.example` lists it. The rest of 011 stands. (011 lists three values; the stream config of 021 already made it six.)

- `027-android-variants-follow-material-3.md` puts the ripple instead of opacity on press across the pressable components on Android. Since 044, the rows and cards of songs, albums, playlists and artists fade lightly on both platforms instead.
- `008-design-tokens-and-single-dark-theme.md` lists "durations and one spring" among the tokens. Since issue 214 there are two springs: `motion.spring` and `motion.springSettle`, the critically damped one of surfaces that must reach rest without passing it.

## Files

- `001-react-native-with-expo.md` — why the app stays on React Native
  with Expo instead of going native, and why desktop is not designed
  until V2 has shipped.
- `002-pnpm-monorepo-with-platform-free-core.md` — why the repo is
  three pnpm workspaces, why `core` imports nothing from the platform
  and talks through ports, and why adapters live in the app.
- `003-expo-sdk-version-policy.md` — why the app always targets the
  latest stable Expo SDK, at most one behind, upgraded in a PR of its
  own with the React Compiler on.
- `004-expo-audio-behind-the-player-port.md` — why the audio engine is
  `expo-audio` behind a `player` port that no library type crosses, and
  why `react-native-track-player` v5 is the plan B, not the plan A.
- `005-tanstack-query-with-cache-control-times.md` — why server state
  in the UI goes through TanStack Query, why cache times come from the
  backend's `Cache-Control` and never from a literal, and why user data
  is invalidated on mutation.
- `006-zod-at-the-http-edge-as-source-of-types.md` — why every response
  is parsed by a zod schema in `core` and the domain types are inferred
  from it, and what happens to a body that fails.
- `007-supabase-for-auth-only-session-in-secure-store.md` — why the
  client uses Supabase for authentication and nothing else, and why the
  session lives in `expo-secure-store`.
- `008-design-tokens-and-single-dark-theme.md` — why every visual value
  is a token in `packages/ui`, and why there is one dark theme and no
  light mode.
- `009-i18n-es-and-en-mandatory.md` — why every visible string ships
  in Spanish and English from the first screen, and how `reason` values
  reach the user.
- `010-import-boundaries-enforced-by-eslint.md` — why the package
  boundaries are ESLint rules in the gate, and why `no-restricted-*`
  rules were chosen over a boundaries plugin.
- `011-no-secrets-in-code-and-provider-never-named.md` — why the only
  env values are three public ones, and why the external provider is
  never named in code, docs, tests, commits or issues.
- `012-squash-only-merges-on-main.md` — why main only takes squash
  merges with linear history, and why each pull request lands as one
  commit named by its title.
- `013-short-path-for-docs-only-changes.md` — why a change that only
  touches documentation can skip refinement, planning, review and
  verification, which three conditions admit it, and why minor review
  findings get one fix cycle.
- `014-ship-through-a-script-and-a-skill.md` — why the last step of the
  loop is a shell script plus a skill instead of an agent, what each
  half owns, and why nothing reads previous pull requests to learn
  their shape.
- `015-one-pass-loop-with-a-scripted-path-check.md` — why the loop
  picks its path with a script instead of three conditions, runs the
  gate and the review once, plans and refines only when the issue needs
  it, and freezes the scope at the start.
- `016-queries-do-not-retry-automatically.md` — why the query client sets
  `retry: false`, so an error reaches the screen within the HTTP
  client's 15 seconds instead of about 67, and the error state's retry
  is the only one.
- `017-native-tabs-and-glass-surfaces.md` — why the tab bar is native on
  iOS 26+ and `FloatingTabBar` elsewhere, and why `GlassSurface` is the
  only importer of `expo-glass-effect`.
- `018-infinite-query-cache-time-and-cursor-restart.md` — why an infinite
  query's stale time is the smallest max-age among its pages, and why the
  shared infinite-query hook drops the pages before a restart from the
  first page.
- `019-dominant-color-behind-an-adapter.md` — why the dominant color of a
  cover comes from `react-native-image-colors` behind an adapter with no
  port, loaded only where its native module exists, and why the surfaces
  stay neutral where it does not. Superseded by 030.
- `020-shared-detail-routes-per-tab.md` — why the four tabs are groups
  sharing one layout, so a detail screen opens inside the current tab and
  keeps that tab's back stack.
- `021-stream-resolution-in-the-client-behind-a-config-port.md` — why the
  client resolves a track's stream URL itself, behind a `config` port with
  three public values, instead of receiving it from the backend.
- `022-local-database-with-append-only-migrations.md` — why the app keeps a
  local SQLite database behind a `db` port, and why its migrations are
  numbered, append-only and never edited.
- `023-native-track-menu-behind-a-single-ui-importer.md` — why the iOS track
  menu is `@expo/ui`'s system menu behind one `packages/ui` importer, with a
  sheet where the native module is missing.
- `024-import-cycles-fail-lint-with-import-x.md` — why an import cycle fails
  `pnpm lint` through `eslint-plugin-import-x`, despite ADR 010's no-plugin
  rule, and why relative side-effect imports are banned.
- `025-swiftui-edit-list-through-a-single-expo-ui-loader.md` — why the
  single importer of `@expo/ui` is the loader `components/swiftUI.ts`, so
  the track menu and the playlist edit list can both draw SwiftUI.
- `026-masked-blur-behind-two-single-ui-importers.md` — why the iOS detail
  strip's blur is `expo-blur` under a masked view, each behind one
  `packages/ui` importer, and why it fades through its mask instead of its
  parent's opacity.
- `027-android-variants-follow-material-3.md` — why Android follows
  Material 3 with only brand adjustments while iOS does not change, why one
  helper decides the Android branches, and in what order the Android
  variants land.
- `028-first-pnpm-patch-and-jest-30.md` — why the masked view's type
  declarations carry the repo's first pnpm patch, when to drop it, and why
  jest moved to 30 with Expo SDK 58.
- `029-images-through-expo-image-behind-a-single-ui-importer.md` — why every
  image is drawn with `Picture`, the only importer of `expo-image`, with the
  memory and disk cache, no transition on iOS, a fade on Android only for a network load and a recycling key
  from the URL.
- `030-cover-color-from-the-backend.md` — why the album, playlist, player and mini player backgrounds read `image.color` from the backend instead of extracting it on the device, and how a color that arrives after mount fades in.
- `031-window-insets-from-a-root-context.md` — why full-window surfaces and the floating bar's clearance read the window's insets from a root provider that throws outside it, instead of the nearest safe-area provider, which inside an iOS native tab includes the tab bar, and which readers stay on the nearest one, and why the iOS `Sheet` is attached to the bottom and side edges like the system sheet, and why the sheet's backdrop fades in place while only the sheet slides.
- `032-device-onboarding-mark-wins-over-the-server.md` — why the gate trusts a device-stored mark, scoped by the account's user id through `AuthPort.getUserId`, over `GET /profile/me`, and never undoes it, and why the id and not the email.
- `033-spanish-strings-use-voseo.md` — why every Spanish string addresses the user with voseo ("Buscá", "tenés", "para vos"), keeping the forms shared with tú ("tu", "tus", "te").
- `034-agent-gate-runs-alone-and-is-limited-by-progress.md` — why the gate of `implement-issue` is denied unless it runs alone with a long timeout, why its attempts are limited by progress (stage, step, failures) with a cap of 6 instead of a fixed three, and why a denial stays in force until the agent stops.
- `035-android-docked-tab-bar-instead-of-material-3-navigation-bar.md` — why Android draws a docked tab bar in the player sheet's tab style instead of the Material 3 navigation bar, which departures from M3 are deliberate, and why one function gives the bar's height and the screens' clearance.
- `036-connectivity-source-and-reachability-probe.md` — why the connectivity library's own reachability probe, left at its default URL, is the one HTTP request outside the core client (so offline means only no internet and a backend outage stays a server cause), and the connectivity design around it: one source, local queries always on, offline play failing at once, a play-start store, an error boundary per root route.
- `037-expo-audio-patch-for-lock-screen-controls.md` — why expo-audio carries a pnpm patch (lock screen next and previous on a single player, the lock screen's duration), the engine kept across tracks with its audio session active, the background plugin options, and when to remove the patch.
- `038-ai-api-key-on-the-device-verified-against-the-provider.md` — why the user's own AI key is checked straight against the AI provider from `core` and kept only in the device's secure store, through one `expo-secure-store` adapter.
- `039-early-beta-ai-three-providers-one-rule-set.md` — why Claude, ChatGPT and Gemini are three implementations of one `AiProviderClient` in `core` over the `http` port with no adapter each, why one AI is active and choosing another deletes the previous key, where the key record and the chosen AI and model are stored, and the recommended models and text-model filters.
- `040-keyboard-attached-composer-through-one-adapter.md` — why the AI chat's composer follows the keyboard with `react-native-keyboard-controller` behind one adapter, at the versions Expo Go 58 ships, with Reanimated and worklets only as its peers.
- `041-ios-plays-the-hls-audio-playlist.md` — why iOS plays the audio-only playlist of the HLS master instead of the direct URL, which can stop partway through, why the master is the fallback, and why Android keeps the direct URL.
- `042-missing-colors-of-ai-playlists-are-asked-for.md` — why the colors an AI
  playlist's songs come without are asked for a bounded number of times and
  reach the store and the queue, and why the color behind an AI cover is
  computed on the client.
- `043-android-dock-eased-fade-behind-the-mini-player.md` — why the Android docked bar's fade runs behind the status strip and the mini player down to the tab row on an eased curve, why the Android mini player casts the lighter shadow, and why its tint sits under a dark filter.
- `044-soft-press-on-content.md` — why the rows and cards of songs, albums,
  playlists and artists fade lightly on both platforms, from a token of their
  own, instead of the press of the controls.
- `045-android-prefers-opus-audio.md` — why Android plays the Opus format
  first and AAC only as the fallback, whatever their bitrates, and why
  iOS does not change.
