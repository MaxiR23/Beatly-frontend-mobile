// INFO: a port of the backend's color adjustment to the dark theme (beatly-backend, its ADR 023), for the colors the backend never sees: only the OKLCH lightness moves, up to 1.5:1 over color.surface.base or down to 4.5:1 of white text; a copy, so a change of the backend's algorithm or limits is copied here.
import { color } from "../tokens/color.ts";

type Rgb = readonly [number, number, number];
const WHITE: Rgb = [255, 255, 255];
const MIN_BACKGROUND_CONTRAST = 1.5;
const MIN_WHITE_TEXT_CONTRAST = 4.5;
const STEP = 0.001;
const CHROMA_SEARCH_STEPS = 30;
const GAMUT_EPSILON = 1e-6;

// sRGB hex, channels and WCAG contrast.
const toRgb = (hex: string): Rgb => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const linear = (value: number): number => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const encode = (value: number): number => {
  const c = Math.min(1, Math.max(0, value));
  return Math.round((c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
};
const luminance = ([r, g, b]: Rgb): number =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const contrast = (a: Rgb, b: Rgb): number => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

// OKLab: the lightness moves and the two color axes stay.
function toLab(rgb: Rgb): Rgb {
  const [r, g, b] = [linear(rgb[0]), linear(rgb[1]), linear(rgb[2])];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function toLinear(lightness: number, a: number, b: number): Rgb {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

// Out of sRGB, the chroma shrinks until the color fits, keeping lightness and hue.
const inGamut = (rgb: Rgb): boolean =>
  rgb.every((c) => c >= -GAMUT_EPSILON && c <= 1 + GAMUT_EPSILON);
function fromLab(lightness: number, a: number, b: number): Rgb {
  let share = 1;
  if (!inGamut(toLinear(lightness, a, b))) {
    let low = 0;
    let high = 1;
    for (let i = 0; i < CHROMA_SEARCH_STEPS; i += 1) {
      const mid = (low + high) / 2;
      if (inGamut(toLinear(lightness, a * mid, b * mid))) low = mid;
      else high = mid;
    }
    share = low;
  }
  const [r, g, b2] = toLinear(lightness, a * share, b * share);
  return [encode(r), encode(g), encode(b2)];
}

// A color too close to the background is lightened; one too light for white text is darkened.
export function adjustForDarkTheme(hex: string): string {
  const base = toRgb(color.surface.base);
  let rgb = toRgb(hex);
  const [lightness, a, b] = toLab(rgb);
  let step = Math.round(lightness / STEP);
  if (contrast(rgb, base) < MIN_BACKGROUND_CONTRAST) {
    while (contrast(rgb, base) < MIN_BACKGROUND_CONTRAST && step < 1000) {
      step += 1;
      rgb = fromLab(step * STEP, a, b);
    }
  } else {
    while (contrast(WHITE, rgb) < MIN_WHITE_TEXT_CONTRAST && step > 0) {
      step -= 1;
      rgb = fromLab(step * STEP, a, b);
    }
  }
  return `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}
