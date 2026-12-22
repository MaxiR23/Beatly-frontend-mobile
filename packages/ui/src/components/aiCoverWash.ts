// INFO: the color behind a screen whose cover is an AI one: the family's wash token, rotated by the cover's hue as the cover itself is, then adjusted to the dark theme.
import { aiCover, type AiCoverFamily } from "../tokens/aiCover.ts";
import { adjustForDarkTheme } from "./darkThemeColor.ts";
import { rotateHue } from "./hueShift.ts";

export function aiCoverWash({ family, hue }: { family: AiCoverFamily; hue: number }): string {
  return adjustForDarkTheme(rotateHue(aiCover.families[family].wash, hue));
}
