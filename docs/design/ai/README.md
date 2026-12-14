# AI (Early Beta): design reference

Reference designs for the AI feature. They were drawn as web mockups and
prototypes, so they are HTML and CSS, not app code.

## How to use these files

- Read them for exact values: colors, sizes, spacing, radii, copy (es),
  order of elements, states and animation timings.
- Do not port the HTML or CSS. Build every screen in React Native with the
  existing components of @beatly/ui and its tokens. Where a value in a
  mockup matches a token, use the token.
- Copy (Spanish) is final unless the issue says otherwise. English copy goes
  through i18n like the rest of the app.
- Text in square brackets (`[Canción]`, `[Modelo recomendado]`, `[N]`) is a
  placeholder for real data.
- Ignore the markup that only makes the mockup work: `<x-dc>`, `<sc-if>`,
  `<sc-for>`, `{{ ... }}` holes, the `class Component extends DCLogic`
  script, `support.js`, and dashed "prototype only" buttons such as
  "Otra sorpresa", "Volver a abrirla", "Ver de nuevo" and
  "Ver animación de nuevo".

## Files

### settings/
- `AiAccountSheet` and `AiAndroidAccountSheet`: the "Ajustes" row in the
  account sheet (iOS and Android).
- `AiSettings*` (iOS) and `AiAndroidSettings*`: Settings with one provider,
  in four states: Empty (no key), Checking, Valid (active), Invalid.
  Already built in issue 180; kept for reference.
- `AiMultiEmpty`, `AiProviderSheet`, `AiMultiValid`, `AiModelSheet`: the new
  multi-provider version. The "Proveedor" row opens the provider sheet
  (no logos, name plus company), and the active state adds the "Modelo"
  row with the "Recomendado" label and the model sheet.

### chat/
- `ChatWithSong`: the AI tab and the full-screen chat while a song plays.
  Only the `slide` transition is approved. The `zoom` and `reveal` CSS in
  the file are rejected alternatives: ignore them.
- `ChatNoSong`: the same chat with nothing playing.
- Timings in these files already match `motion.ts`: open 400 ms with
  `motion.easing.enter`, close 250 ms with `motion.easing.exit`, the screen
  behind at `motion.behindSheetScale` and darkened, and content entering
  like `detailCascade` (12 pt offset, 300 ms). Use the tokens, not the CSS
  numbers. Under reduce motion: fade only.

### covers/
- `Covers`: the 8 cover families, with each family's gradient, shapes and
  entrance animation. `preview-5-families.png` shows five of them at rest.
- Things CSS does here that React Native cannot do the same way, and how
  to handle them:
  - `filter: hue-rotate(...)` (the AI's color shift): rotate the hue of
    each gradient stop and shape color in code before drawing. Never rotate
    the title or "Beatly" text color.
  - `container-type` and `cqw` font sizes: the title is 12% of the cover
    width and "Beatly" 7%; compute from the measured width.
  - Radial gradients (calma, noche, melancolia): use the gradient support
    the app already has, or react-native-svg radial gradients.
  - The heartbeat line (energia) is an SVG path drawn with a stroke dash
    animation: react-native-svg.
  - `@keyframes`: Reanimated or Animated with the app's motion tokens.

### track-menu/
- `TrackMenu`: the "Preguntar sobre esta canción" row and its first-time
  icon animation (spins in, a shine crosses it, a violet pulse, three small
  stars). Every later open: still icon.

### feedback/
- `PlaylistResultWithThumbs`: the playlist result card (cover beside the
  title, "Beatly · [N] canciones", Reproducir, Guardar) and the
  "¿Te sirvió esta playlist?" thumbs, the reasons after a thumbs down, and
  the thank-you line.
- `SessionFeedback`: the sheet shown when the chat closes, at most once a
  day and only after at least one AI answer.
