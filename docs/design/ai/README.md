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
  script, `support.js`, and every control that only drives the mockup:
  dashed "prototype only" buttons ("Otra sorpresa", "Volver a abrirla",
  "Ver de nuevo", "Ver animación de nuevo"), "Ver recorrido",
  "Ver recorrido solo", "Probar pregunta", "Probar playlist", the
  "Velocidad real" / "Cámara lenta" switch, the "Antes / Después" switch
  and the option panel of `ChatMotion`.
- When two files disagree, the newer decision below wins. Older files
  that still show violet (`chat/ChatWithSong`, `chat/ChatNoSong`,
  `feedback/PlaylistResultWithThumbs`) are kept for layout and the open
  transition only: their colors are superseded by Glaciar.

## Decisions of the polish round (December 2026)

| Topic | Decision | File |
|---|---|---|
| AI color | Glaciar: one cool tone. Accent "Escarcha" `#C4DCF2`; the mark's gradient `#EEF2F7` to `#9FD4FF`, used only on the sparkle icon and on nothing else. No violet, blue, pink, multicolor stars or gradient fills anywhere. | `colors/AiColors` (option 6) |
| AI mark | A rounded square of `surface.control` with the sparkle drawn in the Glaciar gradient. Never a filled gradient badge. | `chat/ChatMotion` header |
| Working indicator | The iOS-style 8-tick spinner in Escarcha, then one line of text with a gray-to-white shine (`#6f6f6f` / `#ffffff`). One line only, ellipsis, never two. Replaces the typing dots. | `chat/Generating` (B2), `chat/ChatMotion` |
| Phrases | One list per task. They advance one by one and stay on the last one (no loop). Pregunta: "Pensando…", "Escuchando de nuevo…", "Armando la respuesta…". Web (future): "Buscando en la web…", "Escarbando en las fuentes…", "Leyendo lo último…", "Armando la respuesta…". Playlist: "Buscando la vibra justa…", "Eligiendo los temas…", "Ordenando el setlist…", "Dándole el toque final…". | `chat/ChatMotion` |
| User bubble | `#262626`, white text, radius 20 on every corner, no tail. | `chat/ChatMotion` |
| AI answer | No bubble and no mark above it: plain text on the background, full width. A playlist goes in its own card (`surface.raised`, 1 px `surface.border`, radius 16). | `chat/ChatMotion` |
| AI text entrance | "Palabras": each word fades in, 45 ms apart. | `chat/ChatMotion` (group 1) |
| Sending | "Crece": the bubble grows from its bottom right corner (scale 0.6 to 1, 350 ms). | `chat/ChatMotion` (group 2), `chat/SendButton` |
| Send button | Outside the field, same height as the field. Inside: "Despega", the arrow leaves upward and comes back in from below (400 ms) while the button presses to 0.88. Gray with an empty field, white with text. No stop button. | `chat/SendButton` (A) |
| New playlist card | "Respira": a very soft cool halo appears once and fades (1.8 s). | `chat/ChatMotion` (group 3) |
| Field on focus | AI chat only: the border turns `rgba(196,220,242,0.45)`, 150 ms. Other fields keep their current focus look for now. | `fields/FieldFocus` ("Borde frío") |
| Fields (all of the app) | Text 16/22 (new field typography token), height 44 on iOS and 48 on Android, in Input, MessageField and SearchBar. | `fields/Inputs` ("Propuesta") |
| New conversation | "+" at the right of the header. Disabled with no messages or while an answer is on its way. The conversation leaves upward and fades (200 ms, exit easing), then the empty state enters with the cascade. | `chat/ChatMotion` |
| History | A clock button beside "+". It opens the "Recientes" sheet (last 4 and "Ver todas"). "Ver todas" pushes the full screen "Conversaciones", grouped Fijadas, Hoy, Ayer, Esta semana, Antes. The open conversation is marked with the Escarcha border, no label (screen readers announce it as current). Option C (small menu) is rejected. | `chat/History` (A to B) |
| Conversation actions | A "⋮" on each row opens Fijar / Desfijar, Editar nombre, Eliminar (red, `status.error`). Long press enters selection mode: check circles, the count in the title, and a bottom bar with Fijar and "Eliminar N". | `chat/HistoryActions` |
| Pin | The row moves to "Fijadas" with a small pop of the pin icon. No check badge. | `chat/HistoryActions` |
| Rename | A sheet with the field. "Guardar" shows the spinner only if saving takes over 300 ms, then a drawn check on an Escarcha button, then the sheet closes and the new name flashes once. | `chat/HistoryActions` |
| Delete | No confirmation dialog. A snackbar "Conversación eliminada · Deshacer" (or "N conversaciones eliminadas") for 4 s with a shrinking line. Without Deshacer the delete becomes final. Deleting the open conversation leaves the chat empty, as with "+". | `chat/HistoryActions` |
| Covers | The Beatly bars logo (the five bars of `layout.logoBars`) small in the top left corner as a signature, instead of the "Beatly" word. Title 8% of the cover width, weight 700, line height 1.15, at most two lines. | `covers/Covers` ("Después"), `covers/CoverInChat` |

## Files

### settings/
- `AiAccountSheet` and `AiAndroidAccountSheet`: the "Ajustes" row in the
  account sheet (iOS and Android).
- `AiSettings*` (iOS) and `AiAndroidSettings*`: Settings with one provider,
  in four states: Empty (no key), Checking, Valid (active), Invalid.
- `AiMultiEmpty`, `AiProviderSheet`, `AiMultiValid`, `AiModelSheet`: the
  multi-provider version.

### colors/
- `AiColors`: six cool tones compared on the same pieces. Glaciar (6) is
  the chosen one; the rest are rejected.

### fields/
- `Inputs`: every text field today and the approved proposal (16/22,
  44 iOS / 48 Android).
- `FieldFocus`: the four focus looks compared; "Borde frío" is chosen for
  the AI chat.

### chat/
- `ChatMotion`: the chat with every decision of this round (bubbles, no AI
  bubble, words entrance, Crece, Respira, Borde frío, the working
  indicator with its phrases, and the "+" button). The option panel at the
  right only switches between alternatives: build the chosen ones listed
  above.
- `SendButton`: the four send button animations side by side; A
  ("Despega") is chosen.
- `Generating`: the working indicator; B2 (ticks) is chosen, B1 (ring) is
  rejected.
- `History`: the history flow, A (sheet) to B (full screen).
- `HistoryActions`: the row menu with pin, rename and delete, and the long
  press selection mode, with their animations.
- `ChatWithSong`, `ChatNoSong`: the AI tab and the open and close
  transition (`slide` only). Their colors and bubbles are superseded.
- Timings already match `motion.ts`: open 400 ms with
  `motion.easing.enter`, close 250 ms with `motion.easing.exit`, the screen
  behind at `motion.behindSheetScale` and darkened, and content entering
  like `detailCascade` (12 pt offset, 300 ms). Use the tokens, not the CSS
  numbers. Under reduce motion: fade only, and no shine, spinner rotation
  or word stagger.

### covers/
- `Covers`: the 8 cover families, with each family's gradient, shapes and
  entrance animation. Use the "Después" state. `preview-5-families.png`
  shows five of them at rest (old title size).
- `CoverInChat`: the playlist result in the chat with the new cover.
- Things CSS does here that React Native cannot do the same way, and how
  to handle them:
  - `filter: hue-rotate(...)` (the AI's color shift): rotate the hue of
    each gradient stop and shape color in code before drawing. Never rotate
    the title or the logo color.
  - `container-type` and `cqw` sizes: the title is 8% of the cover width
    and the logo 7% wide; compute from the measured width.
  - Radial gradients (calma, noche, melancolia): use the gradient support
    the app already has, or react-native-svg radial gradients.
  - The heartbeat line (energia) is an SVG path drawn with a stroke dash
    animation: react-native-svg.
  - `@keyframes`: Reanimated or Animated with the app's motion tokens.

### track-menu/
- `TrackMenu`: the "Preguntar sobre esta canción" row and its first-time
  icon animation in Glaciar (spins in, a shine crosses it, a cool pulse,
  three small stars in `#EEF2F7`, `#9FD4FF` and `#C4DCF2`). Every later
  open: still icon.

### feedback/
- `PlaylistResultWithThumbs`: the playlist result card and the
  "¿Te sirvió esta playlist?" thumbs (layout only; colors are Glaciar).
- `SessionFeedback`: the sheet shown when the chat closes, at most once a
  day and only after at least one AI answer. The chosen tile uses the
  Escarcha border.
