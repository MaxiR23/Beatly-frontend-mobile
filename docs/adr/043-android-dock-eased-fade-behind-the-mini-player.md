# 043. The Android dock fades with an eased curve behind the mini player, and the mini player's tint sits under a dark filter

## Context

ADR 035 made the fade of the docked bar cover the fade zone and the mini player, ending exactly where the opaque tab row starts. It was drawn as a linear two-color gradient, and on a phone a line showed at that joint. Ending the fade above the mini player, with everything from there down opaque, was tried on a phone: it left two hard black blocks at the sides of the mini player, which is inset from the edges, with the fade only above it. On the same phone the mini player's shadow was too strong, and its flat tint, the cover's color as the backend sends it, stood out too much with loud covers (intense reds, strong pinks).

## Decision

- The fade keeps the extent of ADR 035: from the block's top down to the tab row's top, behind the status strip and the mini player. At their sides the content darkens gradually and is fully opaque only where the tab row starts.
- Its curve is eased, flat at both ends: `color.surface.base` at the opacity stops of `color.gradient.dockFade`, from 0 at the top to 1 at the tab row.
- The opaque `color.surface.base` view covers only the tab row and the bottom inset, and reaches `border.width` up over the end of the fade so no sub-pixel gap shows.
- The block's height, `dockedTabBarHeight` and the screens' clearance do not change.
- The Android mini player casts `shadow.control` instead of `shadow.floating`. Every other floating surface keeps its shadow.
- Right under the mini player, where that shadow is lost on the near-black base, the dock draws a short shade: `color.overlay.backdrop` at the eased `color.gradient.accessoryShade` stops, from behind the mini player's bottom corners to `spacing.md` under its bottom edge, inset `radius.sm` from its sides.
- On the solid surface the mini player's tint is the flat cover color under a dark filter, a layer of `color.overlay.onImage`; both fade in together and neither is drawn without a color. The native glass of iOS 26+ is unchanged.
- The plain flat color and a horizontal gradient at the `color.gradient.detailHero` stops were tried and rejected because loud covers stood out too much.

## Consequences

- Content shows, darkened, at the sides of the status strip and the mini player.
- ADR 035 stands.
- With the lightest gray the backend sends (`#767676`) under the filter, the mini player's title has 9.3:1 and its subtitle 4.0:1, below the 4.5:1 of the detail's info text. This is kept: the filter is the existing token.
