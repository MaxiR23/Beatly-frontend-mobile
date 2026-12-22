// INFO: the image tier rule: the smallest tier the API serves whose side covers the drawn side, small at 3 pixels per point and medium at 2.5, so a detail cover draws the file its card already loaded; the single place a tier is chosen.

export interface ImageTiers {
  readonly small: string;
  readonly medium: string;
  readonly large: string;
}

export type ImageTier = keyof ImageTiers;

// The side in pixels of the small and medium files the API serves (conventions.md, Image tiers); large, 1320, takes anything above medium.
const TIER_PIXELS = { small: 192, medium: 600 } as const;

// The densest phone screens draw 3 pixels per point. Medium stretches to 2.5: large weighs about three times more, and a detail cover waited for it over its bare color.
const PIXELS_PER_POINT = { small: 3, medium: 2.5 } as const;

export function imageTier(points: number): ImageTier {
  if (points * PIXELS_PER_POINT.small <= TIER_PIXELS.small) return "small";
  return points * PIXELS_PER_POINT.medium <= TIER_PIXELS.medium ? "medium" : "large";
}

// Picks one of the three URLs; it never builds or edits one.
export function imageUri(image: ImageTiers, points: number): string {
  return image[imageTier(points)];
}
