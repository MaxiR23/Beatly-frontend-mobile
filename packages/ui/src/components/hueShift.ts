// INFO: color helpers of the AI cover: rotateHue moves a color's hue by some degrees through HSL, keeping its alpha (a #rrggbb comes back as #rrggbb, an rgb() or rgba() as rgba()); clearAlpha is the same color fully transparent, the end of a fading radial gradient. Any other input is returned unchanged.
interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const FUNCTIONAL = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i;

function parse(color: string): { rgba: Rgba; hex: boolean } | null {
  const hex = HEX.exec(color);
  if (hex) {
    const [, r = "0", g = "0", b = "0"] = hex;
    return {
      rgba: {
        r: Number.parseInt(r, 16),
        g: Number.parseInt(g, 16),
        b: Number.parseInt(b, 16),
        a: 1,
      },
      hex: true,
    };
  }
  const fn = FUNCTIONAL.exec(color);
  if (fn) {
    const [, r = "0", g = "0", b = "0", a] = fn;
    return {
      rgba: { r: Number(r), g: Number(g), b: Number(b), a: a === undefined ? 1 : Number(a) },
      hex: false,
    };
  }
  return null;
}

const hex2 = (value: number) => Math.round(value).toString(16).padStart(2, "0");

function format({ r, g, b, a }: Rgba, hex: boolean): string {
  if (hex) return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  return `rgba(${String(Math.round(r))}, ${String(Math.round(g))}, ${String(Math.round(b))}, ${String(a)})`;
}

function toHsl({ r, g, b }: Rgba): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

function fromHsl(h: number, s: number, l: number, a: number): Rgba {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const sector = Math.floor(h / 60) % 6;
  const [r, g, b] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ][sector] ?? [0, 0, 0];
  return { r: ((r ?? 0) + m) * 255, g: ((g ?? 0) + m) * 255, b: ((b ?? 0) + m) * 255, a };
}

export function rotateHue(color: string, degrees: number): string {
  const parsed = parse(color);
  if (!parsed) return color;
  const { h, s, l } = toHsl(parsed.rgba);
  const shifted = (((h + degrees) % 360) + 360) % 360;
  return format(fromHsl(shifted, s, l, parsed.rgba.a), parsed.hex);
}

export function clearAlpha(color: string): string {
  const parsed = parse(color);
  if (!parsed) return color;
  return format({ ...parsed.rgba, a: 0 }, false);
}
