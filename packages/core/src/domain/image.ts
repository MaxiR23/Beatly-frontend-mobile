// INFO: the image tiers of conventions.md, "Image tiers": the same picture in three square sizes, small, medium and large, as ready URLs; image is null when the picture is, a mosaic is the tiers of each element of its legacy list, in the same order; color is the backend's dominant color of the picture, a lowercase #rrggbb already adjusted to the dark theme, null until computed (conventions.md, Color), optional and nullable; POST /images/colors (images.md) answers one element per url sent, ready with its color, or pending or unavailable with none; withColor fills an image's missing color by its small url.
import { z } from "zod";

const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/);

export const imageTiersSchema = z.object({
  small: z.string(),
  medium: z.string(),
  large: z.string(),
  color: colorSchema.nullish(),
});
export type ImageTiers = z.infer<typeof imageTiersSchema>;

export const imageColorsResultSchema = z.object({
  colors: z.array(
    z.discriminatedUnion("status", [
      z.object({ url: z.string(), status: z.literal("ready"), color: colorSchema }),
      z.object({ url: z.string(), status: z.literal("pending"), color: z.null() }),
      z.object({ url: z.string(), status: z.literal("unavailable"), color: z.null() }),
    ]),
  ),
});
export type ImageColorsResult = z.infer<typeof imageColorsResultSchema>;

// The image with its missing color filled in (colors by `small` url); the same object when nothing changes.
export function withColor(
  image: ImageTiers | null,
  colors: ReadonlyMap<string, string>,
): ImageTiers | null {
  if (image === null || (image.color ?? null) !== null) return image;
  const color = colors.get(image.small);
  return color === undefined ? image : { ...image, color };
}
