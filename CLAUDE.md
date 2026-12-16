# CLAUDE.md

Guidance for coding agents working in this repository.

## Project

Beatly mobile — the React Native app for Beatly, a music streaming
service. It draws what the Beatly API returns. The API lives in the
backend repo, checked out next to this one at `../beatly-backend`.

Status: rewrite of a previous, unmaintained app. Screens are ported one
at a time, each rewritten against the backend's response contract. The
legacy audit that drives the port lives in the old repo under
`docs/next-step/`; the decisions below win wherever they disagree.

## Stack

- pnpm monorepo with three workspaces:
  - `packages/core`: domain, services and ports. TypeScript only. It
    never imports `react`, `react-native` or `expo-*`, and it is tested
    in Node without a simulator.
  - `packages/ui`: design tokens and components. Receives data and
    callbacks; never fetches.
  - `apps/mobile`: Expo, latest stable SDK, React Compiler on. Holds the
    routes, the screens, the query hooks and every adapter.
- One HTTP client, in `core`, for the Beatly API. It reads `ok`/`reason`
  from the body, validates every response with zod at the edge, and has
  a timeout. The stream resolver (ADR 021), the AI key service and the AI chat service (ADR 038, ADR 039) are its only other callers. The global `fetch` lives in the `http` adapter and
  nowhere else.
- TanStack Query for data in the UI. Cache times come from the
  backend's `Cache-Control` header, exposed by the HTTP client. They
  are never hardcoded in a hook.
- Audio: `expo-audio` behind the `player` port. Only its adapter
  imports it.
- Supabase for auth only, behind the `auth` port. Every other byte
  goes through the backend API, except the stream resolution request
  and the audio itself, which go to the external provider (ADR 021),
  and the connectivity library's own reachability probe on iOS, which
  goes to its default URL, a third-party host, to tell no internet apart
  from a backend outage (ADR 036), and the AI key check and the AI chat, which go from the phone straight to the chosen
  AI's fixed API host (Anthropic, OpenAI or Google) with the user's own
  key (ADR 038, ADR 039).
- i18n in `es` and `en` from the first screen. Single dark theme,
  defined once in `packages/ui` tokens.
- Tests: vitest in `core`; jest-expo only where React Native is
  actually needed; `node --test` for the repo scripts, in `scripts/test/`.
- Hooks with lefthook. Gate: `pnpm typecheck`, `pnpm lint`, `pnpm test`.

## Commands

    pnpm install                 also installs the git hooks (lefthook)

    pnpm dev                     Expo dev server for apps/mobile
    pnpm gate                    typecheck, lint and test; what scripts/ship.sh runs
    pnpm typecheck               tsc across all workspaces
    pnpm lint                    eslint (with import boundaries) + prettier --check
    pnpm test                    vitest in core, jest-expo in mobile and ui, node --test in scripts/test
    pnpm --filter @beatly/core test -- <pattern>
    pnpm format                  to fix formatting

The local gate is `pnpm gate`: `pnpm typecheck`, `pnpm lint`,
`pnpm test`. Hooks:
pre-commit runs eslint and prettier on the staged files, commit-msg
runs commitlint, pre-push runs typecheck and test. CI runs all three
and is not skippable.

## API contract

The contract is owned by the backend and defined in
`../beatly-backend/docs/api/conventions.md`, with one file per domain
next to it. Read the domain's file before touching a screen that uses
it. Never guess a route, a field or a `reason`.

Every response is one of two shapes:

    {"ok": true,  "data": ...}
    {"ok": false, "reason": "snake_case"}

Growable lists come as `{"items": [...], "page": {...}}` inside `data`,
with an opaque cursor.

How the client consumes it:

- Branch on `ok` in the body, not on the HTTP status. `reason` is a
  stable identifier for branching and maps to an i18n key. It is never
  shown raw.
- The HTTP client turns each response into one of three outcomes:
  success with schema-validated data, API failure with its `reason`,
  or transport failure (timeout, network, body that fails the schema).
  Services return those outcomes; they never throw for an expected
  `reason`.
- An expected empty state is a value, not an error: `items: []`,
  `lyrics: null`, three empty lists, `artist: null`. The screen draws
  its empty state. Never turn it into a retry.
- Any list that can grow uses the shared paginated helper in `core`
  and the shared infinite-query hook in `apps/mobile`. A 422
  `invalid_cursor` discards the cursor and refetches the first page.

## Layering

Dependencies point one way: `apps/mobile` depends on `ui` and `core`;
`ui` depends on `core`; `core` depends on nothing in the repo. ESLint
enforces the boundaries; nobody relies on discipline.

Ports are interfaces in `packages/core/src/ports/`: `http`, `auth`,
`player`, `config`, `log`, `storage`, `db`, `aiKey`. Each one has exactly one adapter
in `apps/mobile/src/adapters/` and an in-memory fake for tests. A
service receives its ports; it never imports a library. `createCore()`
wires the adapters once, at app start.

Screens draw. They read a query hook, map data to `ui` components and
call a mutation. Business logic that cannot be expressed as "map this
response to these components" belongs to the backend, and a screen
that needs it opens a backend issue instead of computing it here.

## Hard rules

- The backend does the heavy logic; the front only draws. No ranking,
  aggregating, deduplicating or re-sorting large sets on the client.
- No colors, sizes, spacing, radii or font values outside
  `packages/ui` tokens. Not in a `StyleSheet`, not inline, not in a
  gradient.
- No visible text outside i18n. Every string ships in `es` and `en`
  in the same change.
- No HTTP call outside `core`: the Beatly API goes through the `core`
  client, the external provider's stream endpoint through the stream
  resolver (ADR 021), and the chosen AI's key check and its chat through the
  AI key service and the AI chat service (ADR 038, ADR 039), at a URL fixed in the code. The one other exception is the connectivity
  library's own reachability probe on iOS, left at its default URL (a
  third-party host) to tell no internet apart from a backend outage (ADR 036). The global `fetch` appears in exactly one file,
  `apps/mobile/src/adapters/http.ts`, behind the `http` port. Screens
  and hooks never build a URL.
- No external library imported outside its adapter. `expo-audio`,
  `@supabase/*`, storage, file system: each one lives in one file
  under `apps/mobile/src/adapters/` (`expo-secure-store` in `auth.ts`
  for the session and in `secureStore.ts` for the AI key, and in no other
  adapter, pinned in `eslint.config.js`, ADR 038). The one exception: libraries that
  draw UI have a single importer in `packages/ui` (`Icon.tsx`,
  `GlassSurface.tsx`, `GradientFill.tsx` (gradients, one stroked path and the logo bars, `LogoBars`), `swiftUI.ts`, `BlurFill.tsx`, `AlphaMask.tsx`, `Picture.tsx`), enforced in `eslint.config.js`; see ADR 017, ADR 023, ADR 025, ADR 026 and ADR 029.
- Never name the external provider, in code, comments, docs, tests or
  commits. It is "the external provider". The rule covers the catalog and stream
  provider; the AI providers, Claude by Anthropic, ChatGPT by OpenAI and
  Gemini by Google, are named (ADR 038, ADR 039).
- Zero secrets in the code. The only env values are the API base URL,
  the Supabase URL and anon key, and the three stream config values
  (endpoint, client name and version; ADR 021), all public by design,
  plus `APPLE_TEAM_ID`, the one build-time value without the
  `EXPO_PUBLIC_` prefix: the public Apple Team ID for local iOS signing,
  embedded in the native build's app config, not secret and not
  versioned. Anything else has no place in a client bundle. The user's own AI key is
  not a code secret: the user types it and it lives only in the
  device's secure store (ADR 038).
- No direct `console.*`. Use the `log` port. No `any`, explicit or via
  a cast; a response without a type gets a zod schema.
- No `catch` that swallows an error and returns an empty value or a
  success. A failure reaches the screen as a typed outcome.
- A `reason` or an error message is never shown to the user as text.
  It maps to an i18n key, or to the generic error state.
- No `useMemo`, `useCallback` or `memo` unless the line above carries
  an `eslint-disable-next-line no-restricted-syntax -- <why>` saying
  why the React Compiler is not enough for that case. The compiler
  memoizes; a manual one without that comment hides a data-flow
  problem and is Blocking in review.

## Layout

    apps/mobile/
      app/                  expo-router routes, thin files that render a screen
      src/screens/          one folder per screen
      src/queries/          TanStack Query hooks over core services
      src/adapters/         one file per external library: http, auth, player, config, log, storage, db, secureStore, i18n, device, network, keyboard
      src/i18n/es/ en/      one namespace per screen, key parity enforced by a test
      src/providers/        thin React providers over core and over the window's insets
      src/auth/             pure helpers of the auth adapter (no library import)
      test/                 mirrors src/
    packages/core/
      src/ports/            the eight interfaces
      src/http/             the single HTTP client and the paginated helper
      src/db/               the local database's migrations
      src/domain/           zod schemas and the types inferred from them
      src/services/         use cases, one file per API domain
      test/                 mirrors src/; fakes under test/fakes/
    packages/ui/
      src/tokens/           color, spacing, radius, typography, motion,
                            icon, border, shadow, palette, blur
      src/components/
      test/                 mirrors src/
    docs/                   workflow, testing, building, repository setup
    docs/adr/               architecture decision records
    docs/features/          one file per screen: endpoints it uses, states it draws
    scripts/                ship.sh: the mechanical half of shipping an issue
                            loop-path.sh: prints short or full from the changed files
                            gate-limit.mjs: hook that runs the gate of implement-issue
                            alone and limits it by progress
    scripts/test/           node --test cases for the scripts, plus repo-wide source
                            guards (Node types are not in the workspaces)
    .claude/settings.json   project permissions and the gate-limit
                            hooks; permissions: the gate commands, pnpm
                            format, pnpm --filter, pnpm exec commitlint,
                            the scripts, read-only git (fetch, diff,
                            status, log, ls-files), gh issue
                            view/create/edit, gh label list and gh pr
                            view/list allowed; any direct git push, gh pr
                            merge and reading .env denied

## Definition of done

A screen is done when it has all five:

1. Data through `core`: a service with its schema, a query hook whose
   cache time comes from `Cache-Control`.
2. Every state drawn: loading, with data, expected empty, error with
   retry. Each `reason` the screen branches on is mapped to i18n.
3. Strings in `es` and `en`; every visual value a token.
4. Tests for the service's four cases: with data, expected empty,
   `ok: false` with the reason the screen needs, and transport failure.
   Component tests only for components with their own logic.
5. Its entry in `docs/features/`.

Tests and implementation ship in the same branch and the same PR.

## Workflow

Work goes through the agent loop: the agents in `.claude/agents/`, the
skills in `.claude/skills/` and the scripts under `scripts/`. The
orchestrator runs in an Opus 5.5 session. It dispatches each stage by name
with a one-line prompt (issue number, plan path, mode), does not read
the agent definitions and does not implement.

    create-issue (skill)    only to open a new issue
    refine-issue (skill)    only when the issue lacks scope, out of scope
                            or acceptance criteria
    plan-issue              only when the issue touches packages/core or
                            a screen; then the owner approves the plan
    implement-issue
    scripts/loop-path.sh    prints short or full
      short -> ship
      full  -> review-changes -> verify-findings (only on Blocking or
               Important findings) -> implement-issue (fix mode) -> ship
    ship (prepare) -> the owner approves the body -> ship (publish)

Scope freeze: the scope is the issue body when the loop starts. What
comes up mid-loop is a new issue, not an addition to the running one.

Path: `scripts/loop-path.sh` prints `short` or `full` from the changed
files. Short only when every changed file is a `.md` and none is
`CLAUDE.md` or under `.claude/` or `.github/`. Short skips review and
verification and goes to `ship`; full goes to `review-changes`. There is
no partial path: the script decides, not judgment.

Gate: `pnpm gate` runs `pnpm typecheck && pnpm lint && pnpm test`.
`implement-issue` runs it once, when the plan is implemented, as a call
of its own (`pnpm gate` alone, foreground, `timeout: 600000`), after
editing with Edit/Write and running the scoped checks. If it fails, it
fixes and reruns: attempts 1 to 3 always run, the fourth to sixth only
if the last one made progress (a later stage, a later step in the same
stage, or the same step with fewer failures), absolute cap 6; then it stops and reports what fails,
why and what it tried. The orchestrator does not move to review or ship
while the gate is not green: it resolves it or stops and reports. The
hook `scripts/gate-limit.mjs` (PreToolUse, PostToolUse,
PostToolUseFailure and SubagentStop) enforces it: inside `implement-issue` it denies,
without counting an attempt, a gate that is chained, piped, redirected,
without that timeout or in the background; it records the stage and the
failures from the output; it denies the gate with no progress or at the
cap, and that denial stays in force for the rest of the run; it removes
the records when the gate passes and when the agent stops; and it denies the gate's parts at the root (`pnpm typecheck`, `pnpm lint`,
`pnpm test`). Each pass is a new dispatch with its own count, never a
continuation. Project hooks load from the `.claude/` of the directory
where the session starts, so the loop's orchestrator session starts at
the repo root. `scripts/ship.sh` runs the gate again before every commit
and every push, without limit. CI runs it too and is not skippable.

Review: one pass of `review-changes` over the diff against
`origin/main` (`git diff origin/main...HEAD` plus what is still
uncommitted), not over whole files. A finding needs a concrete failure scenario or a written rule it
breaks. What the gate catches is not reported, code that follows a
documented convention is never a finding, and zero findings is valid.
`verify-findings` checks the Blocking and Important findings and writes
the fix list; minors go straight to the owner. Blocking and Important
findings are fixed before a pull request is opened. Minors are the
owner's call: one fix cycle, no re-review, and any minor still open is
listed in the pull request.

Issues live in GitHub, read with `gh issue view`. Only `implement-issue`
writes application code; `plan-issue`, `review-changes` and
`verify-findings` never touch it and write only to `.claude/loop/`,
which is not versioned. The `refine-issue` skill drafts the missing
sections of an issue and the `create-issue` skill drafts a new one, from
`.github/ISSUE_TEMPLATE/issue.md`, with one type label and a title that
passes commitlint; each writes to GitHub only after the owner approves
the text.

Only `scripts/ship.sh`, driven by the `ship` skill, creates branches,
commits, pushes and opens or updates pull requests, and only when the
repo owner invokes the skill. The skill names the files of the change;
`scripts/ship.sh prepare` creates the branch if needed, runs the gate,
commits those paths with the issue title and writes
`.claude/loop/pr-N.meta`. The skill then writes the pull request body
to `.claude/loop/pr-N.body.md` from `.github/pull_request_template.md`
and stops: publishing requires the owner's approval of the body.
`scripts/ship.sh publish` checks that nothing moved since prepare, runs
the gate again, pushes and opens or updates the pull request. Nothing
reads previous pull requests, commits or branches to learn their shape.
No agent touches git history or GitHub.

Branches: `w_<YYMMDD>_<type>_<desc>`. Run `date` before naming one.
Commits: conventional commits, single line, no body. The reasoning,
rejected alternatives and risks go in the pull request description.
Pull requests target `main` and close their issue with `Closes #N`.

Decisions and merge: the repo owner.

## Review

These are the repo's hard failures. `review-changes` applies them in the
full loop; they are listed here because they are project rules, not
agent configuration. When `scripts/loop-path.sh` prints `short`,
`review-changes` does not run, and the `ship` skill greps the diff for
the secret and provider ones (and for `https://`) before
`scripts/ship.sh prepare`: the script itself does not read the diff.

Blocking:

- An HTTP call outside the `core` client, the stream resolver, the AI key service and the AI chat service (ADR 038, ADR 039) and the
  connectivity library's own reachability probe (ADR 036), or
  the global `fetch` outside its adapter.
- An external library imported outside its adapter.
- A `useMemo`, `useCallback` or `memo` without the comment that says
  why the React Compiler is not enough.
- A color, size, spacing, radius or font value outside tokens.
- Visible text outside i18n, or a string added in one language only.
- A secret, or the external provider's name, in code, docs or commits.
- A `reason` or error message shown raw to the user.
- A `catch` that swallows an error and returns an empty value or a
  success.
- An expected empty state treated as an error.
- Logic that belongs to the backend computed on the client.
- A `core` file importing `react`, `react-native`, `expo-*` or a
  library directly.

Important:

- `console.*` outside the `log` adapter.
- `any`, explicit or via a cast.
- A cache time hardcoded in a hook instead of read from `Cache-Control`.
- A screen shipped without one of its four states, or a service without
  its expected-empty or transport-failure test.
- A growable list not using the shared paginated helper and hook.
- A screen touched without its `docs/features/` entry updated.

Formatting and lint are not flagged. The gate covers those.

## See also

    ARCHITECTURE.md                             packages, ports, boundaries and why
    DESIGN.md                                   which token serves which visual role
    ../beatly-backend/docs/api/conventions.md   response contract, status codes, reasons
    ../beatly-backend/docs/api/                 per-domain API documentation
    docs/features/                              per-screen documentation
    docs/testing.md                             test conventions and file headers
    docs/workflow.md                            issue to pull request, step by step
    docs/repository-setup.md                    GitHub and local configuration
    docs/adr/                                   architecture decision records
